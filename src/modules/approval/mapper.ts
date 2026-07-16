import type { approvalRequests } from '../../db/schema'

type TApprovalRequestRow = typeof approvalRequests.$inferSelect

export const mapApprovalRequestResponse = (request: TApprovalRequestRow) => ({
  id: request.id,
  workspaceId: request.workspaceId,
  sourceType: request.sourceType,
  sourceId: request.sourceId,
  title: request.title,
  description: request.description,
  reviewerUserIds: request.reviewerUserIds,
  status: request.status,
  decisionComment: request.decisionComment,
  decisionReason: request.decisionReason,
  decidedByUserId: request.decidedByUserId,
  decidedAt: request.decidedAt?.toISOString() ?? null,
  createdByUserId: request.createdByUserId,
  createdAt: request.createdAt.toISOString(),
  updatedAt: request.updatedAt.toISOString()
})

export type TApprovalRequestResponse = ReturnType<typeof mapApprovalRequestResponse>
