import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test'
import { count, eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

import { createApp } from '../src/app'
import {
  approvalAuditLogs,
  approvalRequests,
  outboxEvents
} from '../src/db/schema'
import * as schema from '../src/db/schema'
import { resetDatabase } from '../src/db/test-utils'

const testDatabaseUrl = process.env.TEST_DATABASE_URL
const describeIfDatabase = testDatabaseUrl ? describe : describe.skip

const authHeader = (input?: Partial<{ workspaceId: string; userId: string; actions: string[] }>) =>
  JSON.stringify({
    workspaceId: input?.workspaceId ?? 'wks_1',
    userId: input?.userId ?? 'usr_1',
    actions: input?.actions ?? ['approval:read', 'approval:create', 'approval:decide', 'approval:cancel']
  })

const createBody = {
  sourceType: 'publication',
  sourceId: 'pub_123',
  title: 'Instagram reel draft',
  description: 'Needs final approval',
  reviewerUserIds: ['usr_2', 'usr_3']
}

describeIfDatabase('approval API integration', () => {
  const pool = new Pool({ connectionString: testDatabaseUrl })
  const db = drizzle(pool, { schema })
  const app = createApp(db)

  beforeAll(async () => {
    const migration = await Bun.file('drizzle/0000_initial.sql').text()
    await db.execute(sql.raw(migration))
  })

  beforeEach(async () => {
    await resetDatabase(db)
  })

  afterAll(async () => {
    await pool.end()
  })

  test('health and ready endpoints work', async () => {
    const health = await app.request('/health')
    const ready = await app.request('/ready')

    expect(health.status).toBe(200)
    expect(await health.json()).toEqual({ status: 'ok' })
    expect(ready.status).toBe(200)
  })

  test('creates approval request with audit log, outbox event and idempotency replay', async () => {
    const response = await app.request('/api/v1/workspaces/wks_1/approval-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader(),
        'Idempotency-Key': 'create-1'
      },
      body: JSON.stringify(createBody)
    })
    const replay = await app.request('/api/v1/workspaces/wks_1/approval-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader(),
        'Idempotency-Key': 'create-1'
      },
      body: JSON.stringify(createBody)
    })

    const requestCount = await db.select({ value: count() }).from(approvalRequests)
    const auditCount = await db.select({ value: count() }).from(approvalAuditLogs)
    const outboxCount = await db.select({ value: count() }).from(outboxEvents)

    expect(response.status).toBe(201)
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(await response.clone().json())
    expect(requestCount[0]?.value).toBe(1)
    expect(auditCount[0]?.value).toBe(1)
    expect(outboxCount[0]?.value).toBe(1)
  })

  test('rejects missing permission, missing idempotency key and idempotency body conflict', async () => {
    const noPermission = await app.request('/api/v1/workspaces/wks_1/approval-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader({ actions: ['approval:read'] }),
        'Idempotency-Key': 'create-2'
      },
      body: JSON.stringify(createBody)
    })
    const missingKey = await app.request('/api/v1/workspaces/wks_1/approval-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader()
      },
      body: JSON.stringify(createBody)
    })

    await app.request('/api/v1/workspaces/wks_1/approval-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader(),
        'Idempotency-Key': 'create-3'
      },
      body: JSON.stringify(createBody)
    })

    const conflictResponse = await app.request('/api/v1/workspaces/wks_1/approval-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader(),
        'Idempotency-Key': 'create-3'
      },
      body: JSON.stringify({ ...createBody, title: 'Changed title' })
    })

    expect(noPermission.status).toBe(403)
    expect(missingKey.status).toBe(400)
    expect(conflictResponse.status).toBe(409)
  })

  test('isolates workspaces for list and get', async () => {
    const created = await createRequest(app, 'wks_1', 'create-4')
    await createRequest(app, 'wks_2', 'create-5')

    const ownList = await app.request('/api/v1/workspaces/wks_1/approval-requests', {
      headers: {
        'X-Auth-Context': authHeader({ workspaceId: 'wks_1' })
      }
    })
    const otherGet = await app.request(`/api/v1/workspaces/wks_2/approval-requests/${created.data.id}`, {
      headers: {
        'X-Auth-Context': authHeader({ workspaceId: 'wks_2' })
      }
    })

    const ownListBody = await ownList.json() as { data: Array<{ workspaceId: string }> }
    const firstRequest = ownListBody.data[0]

    expect(ownList.status).toBe(200)
    expect(ownListBody.data).toHaveLength(1)
    expect(firstRequest).toBeDefined()
    expect(firstRequest?.workspaceId).toBe('wks_1')
    expect(otherGet.status).toBe(404)
  })

  test('returns 400 for invalid request id instead of leaking database error', async () => {
    const response = await app.request('/api/v1/workspaces/wks_1/approval-requests/{request_id}', {
      headers: {
        'X-Auth-Context': authHeader()
      }
    })

    expect(response.status).toBe(400)
  })

  test('approves, blocks final status changes and records outbox/audit', async () => {
    const created = await createRequest(app, 'wks_1', 'create-6')
    const approved = await app.request(`/api/v1/workspaces/wks_1/approval-requests/${created.data.id}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader()
      },
      body: JSON.stringify({ comment: 'Approved' })
    })
    const rejectedAfterApprove = await app.request(`/api/v1/workspaces/wks_1/approval-requests/${created.data.id}/reject`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader()
      },
      body: JSON.stringify({ reason: 'Too late' })
    })
    const [request] = await db
      .select()
      .from(approvalRequests)
      .where(eq(approvalRequests.id, created.data.id))
    const auditCount = await db.select({ value: count() }).from(approvalAuditLogs)
    const outboxCount = await db.select({ value: count() }).from(outboxEvents)

    expect(approved.status).toBe(200)
    expect(rejectedAfterApprove.status).toBe(409)
    expect(request?.status).toBe('approved')
    expect(auditCount[0]?.value).toBe(2)
    expect(outboxCount[0]?.value).toBe(2)
  })

  test('rejects and cancels pending requests', async () => {
    const toReject = await createRequest(app, 'wks_1', 'create-7')
    const toCancel = await createRequest(app, 'wks_1', 'create-8')

    const rejected = await app.request(`/api/v1/workspaces/wks_1/approval-requests/${toReject.data.id}/reject`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader()
      },
      body: JSON.stringify({ reason: 'Brand tone is wrong' })
    })
    const cancelled = await app.request(`/api/v1/workspaces/wks_1/approval-requests/${toCancel.data.id}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader()
      },
      body: JSON.stringify({ reason: 'Draft was removed' })
    })

    expect(rejected.status).toBe(200)
    expect(cancelled.status).toBe(200)
  })

  test('only one concurrent final decision can win', async () => {
    const created = await createRequest(app, 'wks_1', 'create-9')
    const [approveResponse, rejectResponse] = await Promise.all([
      app.request(`/api/v1/workspaces/wks_1/approval-requests/${created.data.id}/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Auth-Context': authHeader()
        },
        body: JSON.stringify({ comment: 'Approved' })
      }),
      app.request(`/api/v1/workspaces/wks_1/approval-requests/${created.data.id}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Auth-Context': authHeader()
        },
        body: JSON.stringify({ reason: 'No' })
      })
    ])

    expect([approveResponse.status, rejectResponse.status].sort()).toEqual([200, 409])
  })

  test('sanitizes public responses and outbox payloads', async () => {
    const response = await app.request('/api/v1/workspaces/wks_1/approval-requests', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth-Context': authHeader(),
        'Idempotency-Key': 'create-10'
      },
      body: JSON.stringify({
        ...createBody,
        token: 'must-not-leak',
        providerPayload: { raw: true }
      })
    })

    const responseText = await response.text()
    const events = await db.select().from(outboxEvents)
    const eventsText = JSON.stringify(events)

    expect(responseText).not.toContain('must-not-leak')
    expect(responseText).not.toContain('providerPayload')
    expect(eventsText).not.toContain('must-not-leak')
    expect(eventsText).not.toContain('providerPayload')
  })
})

const createRequest = async (
  app: ReturnType<typeof createApp>,
  workspaceId: string,
  idempotencyKey: string
) => {
  const response = await app.request(`/api/v1/workspaces/${workspaceId}/approval-requests`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Auth-Context': authHeader({ workspaceId }),
      'Idempotency-Key': idempotencyKey
    },
    body: JSON.stringify(createBody)
  })

  expect(response.status).toBe(201)

  return response.json() as Promise<{ data: { id: string } }>
}
