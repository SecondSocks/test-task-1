import { Hono } from 'hono'

import type { TDb } from '../../db'
import { AuthActionEnum, type IAppVariables } from '../auth/types'
import { requireWorkspaceAccess } from '../auth/middleware'
import { badRequest } from '../../shared/errors'
import { jsonResponse } from '../../shared/response'
import { parseWithSchema } from '../../shared/validation'
import { ApprovalRepository } from './repository'
import {
  approveApprovalRequestSchema,
  createApprovalRequestSchema,
  listApprovalRequestsQuerySchema,
  requestIdSchema,
  reasonDecisionSchema
} from './schemas'
import { ApprovalService } from './service'

const getRequiredParam = (value: string | undefined, name: string) => {
  if (!value) {
    throw badRequest(`Missing route param: ${name}`)
  }

  return value
}

const getRequestIdParam = (value: string | undefined) =>
  parseWithSchema(requestIdSchema, getRequiredParam(value, 'requestId'))

export const createApprovalRoutes = (db: TDb) => {
  const routes = new Hono<{ Variables: IAppVariables }>()
  const service = new ApprovalService(new ApprovalRepository(db))

  routes.post(
    '/',
    requireWorkspaceAccess(AuthActionEnum.ApprovalCreate),
    async context => {
      const idempotencyKey = context.req.header('Idempotency-Key')

      if (!idempotencyKey) {
        throw badRequest('Idempotency-Key header is required')
      }

      const body = parseWithSchema(createApprovalRequestSchema, await context.req.json())
      const result = await service.createApprovalRequest({
        workspaceId: getRequiredParam(context.req.param('workspaceId'), 'workspaceId'),
        auth: context.get('auth'),
        idempotencyKey,
        input: body
      })

      return jsonResponse(context, result.body, result.status)
    }
  )

  routes.get(
    '/',
    requireWorkspaceAccess(AuthActionEnum.ApprovalRead),
    async context => {
      const query = parseWithSchema(listApprovalRequestsQuerySchema, context.req.query())
      const result = await service.listApprovalRequests({
        workspaceId: getRequiredParam(context.req.param('workspaceId'), 'workspaceId'),
        query
      })

      return jsonResponse(context, result)
    }
  )

  routes.get(
    '/:requestId',
    requireWorkspaceAccess(AuthActionEnum.ApprovalRead),
    async context => {
      const result = await service.getApprovalRequest({
        workspaceId: getRequiredParam(context.req.param('workspaceId'), 'workspaceId'),
        requestId: getRequestIdParam(context.req.param('requestId'))
      })

      return jsonResponse(context, result)
    }
  )

  routes.post(
    '/:requestId/approve',
    requireWorkspaceAccess(AuthActionEnum.ApprovalDecide),
    async context => {
      const body = parseWithSchema(approveApprovalRequestSchema, await context.req.json())
      const result = await service.approveApprovalRequest({
        workspaceId: getRequiredParam(context.req.param('workspaceId'), 'workspaceId'),
        requestId: getRequestIdParam(context.req.param('requestId')),
        auth: context.get('auth'),
        input: body
      })

      return jsonResponse(context, result)
    }
  )

  routes.post(
    '/:requestId/reject',
    requireWorkspaceAccess(AuthActionEnum.ApprovalDecide),
    async context => {
      const body = parseWithSchema(reasonDecisionSchema, await context.req.json())
      const result = await service.rejectApprovalRequest({
        workspaceId: getRequiredParam(context.req.param('workspaceId'), 'workspaceId'),
        requestId: getRequestIdParam(context.req.param('requestId')),
        auth: context.get('auth'),
        input: body
      })

      return jsonResponse(context, result)
    }
  )

  routes.post(
    '/:requestId/cancel',
    requireWorkspaceAccess(AuthActionEnum.ApprovalCancel),
    async context => {
      const body = parseWithSchema(reasonDecisionSchema, await context.req.json())
      const result = await service.cancelApprovalRequest({
        workspaceId: getRequiredParam(context.req.param('workspaceId'), 'workspaceId'),
        requestId: getRequestIdParam(context.req.param('requestId')),
        auth: context.get('auth'),
        input: body
      })

      return jsonResponse(context, result)
    }
  )

  return routes
}
