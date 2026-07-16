import { sql } from 'drizzle-orm'
import { Hono } from 'hono'

import type { TDb } from './db'
import { authMiddleware } from './modules/auth/middleware'
import type { IAppVariables } from './modules/auth/types'
import { createApprovalRoutes } from './modules/approval/routes'
import { errorResponse, jsonResponse } from './shared/response'

export const createApp = (db: TDb) => {
  const app = new Hono<{ Variables: IAppVariables }>()

  app.onError((error, context) => errorResponse(context, error))

  app.get('/health', context => jsonResponse(context, { status: 'ok' }))

  app.get('/ready', async context => {
    await db.execute(sql`select 1`)
    return jsonResponse(context, { status: 'ready' })
  })

  app.use('/api/v1/workspaces/:workspaceId/*', authMiddleware)

  app.route('/api/v1/workspaces/:workspaceId/approval-requests', createApprovalRoutes(db))

  app.notFound(context => context.json({ error: { code: 'not_found', message: 'Route not found' } }, 404))

  return app
}
