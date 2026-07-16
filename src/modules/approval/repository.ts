import { and, desc, eq, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'

import * as schema from '../../db/schema'
import {
  approvalAuditLogs,
  approvalRequests,
  ApprovalRequestStatusEnum,
  idempotencyKeys,
  outboxEvents
} from '../../db/schema'
import type { TListApprovalRequestsQuery } from './schemas'

type TTransaction = Parameters<Parameters<NodePgDatabase<typeof schema>['transaction']>[0]>[0]
type TExecutor = NodePgDatabase<typeof schema> | TTransaction

export class ApprovalRepository {
  constructor(private readonly db: NodePgDatabase<typeof schema>) {}

  transaction<TResult>(handler: (tx: TExecutor) => Promise<TResult>) {
    return this.db.transaction(handler)
  }

  findIdempotencyKey(input: { workspaceId: string; userId: string; key: string }) {
    return this.db.query.idempotencyKeys.findFirst({
      where: and(
        eq(idempotencyKeys.workspaceId, input.workspaceId),
        eq(idempotencyKeys.userId, input.userId),
        eq(idempotencyKeys.key, input.key)
      )
    })
  }

  insertApprovalRequest(
    tx: TExecutor,
    input: typeof approvalRequests.$inferInsert
  ) {
    return tx.insert(approvalRequests).values(input).returning()
  }

  insertIdempotencyKey(
    tx: TExecutor,
    input: typeof idempotencyKeys.$inferInsert
  ) {
    return tx.insert(idempotencyKeys).values(input)
  }

  insertAuditLog(
    tx: TExecutor,
    input: typeof approvalAuditLogs.$inferInsert
  ) {
    return tx.insert(approvalAuditLogs).values(input)
  }

  insertOutboxEvent(
    tx: TExecutor,
    input: typeof outboxEvents.$inferInsert
  ) {
    return tx.insert(outboxEvents).values(input)
  }

  listApprovalRequests(input: { workspaceId: string; query: TListApprovalRequestsQuery }) {
    const where = input.query.status
      ? and(eq(approvalRequests.workspaceId, input.workspaceId), eq(approvalRequests.status, input.query.status))
      : eq(approvalRequests.workspaceId, input.workspaceId)

    return this.db
      .select()
      .from(approvalRequests)
      .where(where)
      .orderBy(desc(approvalRequests.createdAt))
      .limit(input.query.limit)
      .offset(input.query.offset)
  }

  getApprovalRequest(input: { workspaceId: string; requestId: string }) {
    return this.db.query.approvalRequests.findFirst({
      where: and(
        eq(approvalRequests.workspaceId, input.workspaceId),
        eq(approvalRequests.id, input.requestId)
      )
    })
  }

  getApprovalRequestForUpdate(tx: TExecutor, input: { workspaceId: string; requestId: string }) {
    return tx.execute(sql<typeof approvalRequests.$inferSelect>`
      select *
      from approval_requests
      where workspace_id = ${input.workspaceId}
        and id = ${input.requestId}
      for update
    `)
  }

  updatePendingApprovalRequest(
    tx: TExecutor,
    input: {
      workspaceId: string
      requestId: string
      status: typeof ApprovalRequestStatusEnum.Approved | typeof ApprovalRequestStatusEnum.Rejected | typeof ApprovalRequestStatusEnum.Cancelled
      decisionComment?: string
      decisionReason?: string
      decidedByUserId: string
      decidedAt: Date
    }
  ) {
    return tx
      .update(approvalRequests)
      .set({
        status: input.status,
        decisionComment: input.decisionComment ?? null,
        decisionReason: input.decisionReason ?? null,
        decidedByUserId: input.decidedByUserId,
        decidedAt: input.decidedAt,
        updatedAt: input.decidedAt
      })
      .where(
        and(
          eq(approvalRequests.workspaceId, input.workspaceId),
          eq(approvalRequests.id, input.requestId),
          eq(approvalRequests.status, ApprovalRequestStatusEnum.Pending)
        )
      )
      .returning()
  }
}
