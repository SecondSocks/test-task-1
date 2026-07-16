import { describe, expect, test } from 'bun:test'

import { authContextSchema } from '../src/modules/auth/schema'
import { AuthActionEnum } from '../src/modules/auth/types'
import { createApprovalRequestSchema, requestIdSchema } from '../src/modules/approval/schemas'
import { sha256Hash } from '../src/shared/hash'
import { sanitizePublicValue } from '../src/shared/sanitizer'

describe('validation', () => {
  test('accepts valid auth context', () => {
    const auth = authContextSchema.parse({
      workspaceId: 'wks_1',
      userId: 'usr_1',
      actions: [AuthActionEnum.ApprovalRead]
    })

    expect(auth.workspaceId).toBe('wks_1')
  })

  test('rejects empty reviewer list', () => {
    const result = createApprovalRequestSchema.safeParse({
      sourceType: 'publication',
      sourceId: 'pub_1',
      title: 'Draft',
      reviewerUserIds: []
    })

    expect(result.success).toBe(false)
  })

  test('rejects literal request id placeholder', () => {
    expect(requestIdSchema.safeParse('{request_id}').success).toBe(false)
  })
})

describe('sanitizer', () => {
  test('removes sensitive keys recursively', () => {
    const result = sanitizePublicValue({
      token: 'secret-token',
      nested: {
        email: 'user@example.com',
        title: 'Safe title',
        providerPayload: {
          raw: true
        }
      },
      list: [
        {
          signedUrl: 'https://example.com/signed',
          sourceId: 'pub_1'
        }
      ]
    })

    expect(result).toEqual({
      nested: {
        title: 'Safe title'
      },
      list: [
        {
          sourceId: 'pub_1'
        }
      ]
    })
  })
})

describe('idempotency hash', () => {
  test('is stable for object key order', () => {
    expect(sha256Hash({ title: 'Draft', sourceId: 'pub_1' })).toBe(
      sha256Hash({ sourceId: 'pub_1', title: 'Draft' })
    )
  })
})
