import type { MiddlewareHandler } from 'hono'

import { forbidden, unauthorized } from '../../shared/errors'
import { parseWithSchema } from '../../shared/validation'
import { authContextSchema } from './schema'
import type { IAppVariables, TAuthActionEnum } from './types'

export const authMiddleware: MiddlewareHandler<{ Variables: IAppVariables }> = async (context, next) => {
  const header = context.req.header('X-Auth-Context')

  if (!header) {
    throw unauthorized()
  }

  try {
    context.set('auth', parseWithSchema(authContextSchema, JSON.parse(header)))
  } catch {
    throw unauthorized('Invalid X-Auth-Context header')
  }

  await next()
}

export const requireWorkspaceAccess =
  (action: TAuthActionEnum): MiddlewareHandler<{ Variables: IAppVariables }> =>
    async (context, next) => {
      const auth = context.get('auth')
      const workspaceId = context.req.param('workspaceId')

      if (auth.workspaceId !== workspaceId) {
        throw forbidden('Workspace mismatch')
      }

      if (!auth.actions.includes(action)) {
        throw forbidden(`Missing action: ${action}`)
      }

      await next()
    }
