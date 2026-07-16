import { z } from 'zod'

import { ApprovalRequestStatusEnum } from '../../db/schema'

export const sourceTypeSchema = z.enum(['publication', 'scenario', 'edit', 'external'])

export const approvalRequestStatusSchema = z.enum(ApprovalRequestStatusEnum)

export const requestIdSchema = z.uuid()

export const createApprovalRequestSchema = z.object({
  sourceType: sourceTypeSchema,
  sourceId: z.string().min(1),
  title: z.string().trim().min(1),
  description: z.string().trim().min(1).optional(),
  reviewerUserIds: z.array(z.string().min(1)).min(1)
})

export const listApprovalRequestsQuerySchema = z.object({
  status: approvalRequestStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0)
})

export const approveApprovalRequestSchema = z.object({
  comment: z.string().trim().min(1).optional()
})

export const reasonDecisionSchema = z.object({
  reason: z.string().trim().min(1)
})

export type TCreateApprovalRequestInput = z.infer<typeof createApprovalRequestSchema>
export type TListApprovalRequestsQuery = z.infer<typeof listApprovalRequestsQuerySchema>
export type TApproveApprovalRequestInput = z.infer<typeof approveApprovalRequestSchema>
export type TReasonDecisionInput = z.infer<typeof reasonDecisionSchema>
