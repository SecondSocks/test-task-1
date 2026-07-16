import { ApprovalActionEnum, ApprovalRequestStatusEnum } from '../../db/schema'
import { conflict, notFound } from '../../shared/errors'
import { sha256Hash } from '../../shared/hash'
import { sanitizePublicValue } from '../../shared/sanitizer'
import type { IAuthContext } from '../auth/types'
import { mapApprovalRequestResponse } from './mapper'
import type { ApprovalRepository } from './repository'
import type {
  TApproveApprovalRequestInput,
  TCreateApprovalRequestInput,
  TListApprovalRequestsQuery,
  TReasonDecisionInput
} from './schemas'

interface ICreateApprovalRequestParams {
  workspaceId: string
  auth: IAuthContext
  idempotencyKey: string
  input: TCreateApprovalRequestInput
}

interface IDecideApprovalRequestParams {
  workspaceId: string
  requestId: string
  auth: IAuthContext
}

export class ApprovalService {
  constructor(private readonly repository: ApprovalRepository) {}

  async createApprovalRequest(params: ICreateApprovalRequestParams) {
    const requestHash = sha256Hash(params.input)
    const existingKey = await this.repository.findIdempotencyKey({
      workspaceId: params.workspaceId,
      userId: params.auth.userId,
      key: params.idempotencyKey
    })

    if (existingKey) {
      if (existingKey.requestHash !== requestHash) {
        throw conflict('Idempotency key was already used with another request body')
      }

      return {
        status: existingKey.responseStatus,
        body: existingKey.responseBody
      }
    }

    const responseBody = await this.repository.transaction(async tx => {
      const [request] = await this.repository.insertApprovalRequest(tx, {
        workspaceId: params.workspaceId,
        sourceType: params.input.sourceType,
        sourceId: params.input.sourceId,
        title: params.input.title,
        description: params.input.description,
        reviewerUserIds: params.input.reviewerUserIds,
        status: ApprovalRequestStatusEnum.Pending,
        createdByUserId: params.auth.userId
      })

      if (!request) {
        throw new Error('Approval request was not created')
      }

      const body = {
        data: mapApprovalRequestResponse(request)
      }

      await this.repository.insertAuditLog(tx, {
        workspaceId: params.workspaceId,
        approvalRequestId: request.id,
        actorUserId: params.auth.userId,
        action: ApprovalActionEnum.Created,
        fromStatus: null,
        toStatus: ApprovalRequestStatusEnum.Pending,
        metadata: sanitizePublicValue({
          sourceType: request.sourceType,
          sourceId: request.sourceId,
          reviewerUserIds: request.reviewerUserIds
        })
      })

      await this.repository.insertOutboxEvent(tx, {
        workspaceId: params.workspaceId,
        eventType: 'approval_request.created',
        aggregateType: 'approval_request',
        aggregateId: request.id,
        payload: sanitizePublicValue(body)
      })

      await this.repository.insertIdempotencyKey(tx, {
        workspaceId: params.workspaceId,
        userId: params.auth.userId,
        key: params.idempotencyKey,
        requestHash,
        responseStatus: 201,
        responseBody: body
      })

      return body
    })

    return {
      status: 201,
      body: responseBody
    }
  }

  async listApprovalRequests(params: { workspaceId: string; query: TListApprovalRequestsQuery }) {
    const requests = await this.repository.listApprovalRequests(params)

    return {
      data: requests.map(mapApprovalRequestResponse),
      pagination: {
        limit: params.query.limit,
        offset: params.query.offset
      }
    }
  }

  async getApprovalRequest(params: { workspaceId: string; requestId: string }) {
    const request = await this.repository.getApprovalRequest(params)

    if (!request) {
      throw notFound('Approval request not found')
    }

    return {
      data: mapApprovalRequestResponse(request)
    }
  }

  approveApprovalRequest(params: IDecideApprovalRequestParams & { input: TApproveApprovalRequestInput }) {
    return this.decideApprovalRequest({
      ...params,
      status: ApprovalRequestStatusEnum.Approved,
      action: ApprovalActionEnum.Approved,
      eventType: 'approval_request.approved',
      decisionComment: params.input.comment
    })
  }

  rejectApprovalRequest(params: IDecideApprovalRequestParams & { input: TReasonDecisionInput }) {
    return this.decideApprovalRequest({
      ...params,
      status: ApprovalRequestStatusEnum.Rejected,
      action: ApprovalActionEnum.Rejected,
      eventType: 'approval_request.rejected',
      decisionReason: params.input.reason
    })
  }

  cancelApprovalRequest(params: IDecideApprovalRequestParams & { input: TReasonDecisionInput }) {
    return this.decideApprovalRequest({
      ...params,
      status: ApprovalRequestStatusEnum.Cancelled,
      action: ApprovalActionEnum.Cancelled,
      eventType: 'approval_request.cancelled',
      decisionReason: params.input.reason
    })
  }

  private async decideApprovalRequest(params: IDecideApprovalRequestParams & {
    status: typeof ApprovalRequestStatusEnum.Approved | typeof ApprovalRequestStatusEnum.Rejected | typeof ApprovalRequestStatusEnum.Cancelled
    action: typeof ApprovalActionEnum.Approved | typeof ApprovalActionEnum.Rejected | typeof ApprovalActionEnum.Cancelled
    eventType: string
    decisionComment?: string
    decisionReason?: string
  }) {
    return this.repository.transaction(async tx => {
      const existingRows = await this.repository.getApprovalRequestForUpdate(tx, {
        workspaceId: params.workspaceId,
        requestId: params.requestId
      })
      const [existing] = existingRows.rows

      if (!existing) {
        throw notFound('Approval request not found')
      }

      if (existing.status !== ApprovalRequestStatusEnum.Pending) {
        throw conflict('Approval request already has a final status')
      }

      const decidedAt = new Date()
      const [updated] = await this.repository.updatePendingApprovalRequest(tx, {
        workspaceId: params.workspaceId,
        requestId: params.requestId,
        status: params.status,
        decisionComment: params.decisionComment,
        decisionReason: params.decisionReason,
        decidedByUserId: params.auth.userId,
        decidedAt
      })

      if (!updated) {
        throw conflict('Approval request already has a final status')
      }

      const body = {
        data: mapApprovalRequestResponse(updated)
      }

      await this.repository.insertAuditLog(tx, {
        workspaceId: params.workspaceId,
        approvalRequestId: updated.id,
        actorUserId: params.auth.userId,
        action: params.action,
        fromStatus: ApprovalRequestStatusEnum.Pending,
        toStatus: params.status,
        metadata: sanitizePublicValue({
          decisionComment: params.decisionComment,
          decisionReason: params.decisionReason
        })
      })

      await this.repository.insertOutboxEvent(tx, {
        workspaceId: params.workspaceId,
        eventType: params.eventType,
        aggregateType: 'approval_request',
        aggregateId: updated.id,
        payload: sanitizePublicValue(body)
      })

      return body
    })
  }
}
