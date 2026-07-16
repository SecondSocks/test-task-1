import { relations } from 'drizzle-orm'
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'

export const ApprovalRequestStatusEnum = {
  Pending: 'pending',
  Approved: 'approved',
  Rejected: 'rejected',
  Cancelled: 'cancelled'
} as const

export type TApprovalRequestStatusEnum =
  typeof ApprovalRequestStatusEnum[keyof typeof ApprovalRequestStatusEnum]

export const ApprovalActionEnum = {
  Created: 'created',
  Approved: 'approved',
  Rejected: 'rejected',
  Cancelled: 'cancelled'
} as const

export type TApprovalActionEnum = typeof ApprovalActionEnum[keyof typeof ApprovalActionEnum]

export const approvalRequests = pgTable('approval_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: text('workspace_id').notNull(),
  sourceType: text('source_type').notNull(),
  sourceId: text('source_id').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  reviewerUserIds: text('reviewer_user_ids').array().notNull(),
  status: text('status').notNull().$type<TApprovalRequestStatusEnum>().default(ApprovalRequestStatusEnum.Pending),
  decisionComment: text('decision_comment'),
  decisionReason: text('decision_reason'),
  decidedByUserId: text('decided_by_user_id'),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  createdByUserId: text('created_by_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, table => ({
  workspaceStatusIdx: index('approval_requests_workspace_status_idx').on(table.workspaceId, table.status),
  workspaceCreatedIdx: index('approval_requests_workspace_created_idx').on(table.workspaceId, table.createdAt)
}))

export const idempotencyKeys = pgTable('idempotency_keys', {
  workspaceId: text('workspace_id').notNull(),
  userId: text('user_id').notNull(),
  key: text('key').notNull(),
  requestHash: text('request_hash').notNull(),
  responseStatus: integer('response_status').notNull(),
  responseBody: jsonb('response_body').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, table => ({
  pk: primaryKey({ columns: [table.workspaceId, table.userId, table.key] })
}))

export const approvalAuditLogs = pgTable('approval_audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: text('workspace_id').notNull(),
  approvalRequestId: uuid('approval_request_id').notNull().references(() => approvalRequests.id, { onDelete: 'cascade' }),
  actorUserId: text('actor_user_id').notNull(),
  action: text('action').notNull().$type<TApprovalActionEnum>(),
  fromStatus: text('from_status').$type<TApprovalRequestStatusEnum>(),
  toStatus: text('to_status').$type<TApprovalRequestStatusEnum>(),
  metadata: jsonb('metadata').notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, table => ({
  requestIdx: index('approval_audit_logs_request_idx').on(table.approvalRequestId),
  workspaceIdx: index('approval_audit_logs_workspace_idx').on(table.workspaceId)
}))

export const outboxEvents = pgTable('outbox_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: text('workspace_id').notNull(),
  eventType: text('event_type').notNull(),
  aggregateType: text('aggregate_type').notNull(),
  aggregateId: uuid('aggregate_id').notNull(),
  payload: jsonb('payload').notNull(),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  publishedAt: timestamp('published_at', { withTimezone: true })
}, table => ({
  statusIdx: index('outbox_events_status_idx').on(table.status, table.createdAt),
  aggregateIdx: index('outbox_events_aggregate_idx').on(table.aggregateType, table.aggregateId)
}))

export const approvalRequestsRelations = relations(approvalRequests, ({ many }) => ({
  auditLogs: many(approvalAuditLogs)
}))

export const approvalAuditLogsRelations = relations(approvalAuditLogs, ({ one }) => ({
  approvalRequest: one(approvalRequests, {
    fields: [approvalAuditLogs.approvalRequestId],
    references: [approvalRequests.id]
  })
}))
