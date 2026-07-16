import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

import { AppError } from './errors'
import { sanitizePublicValue } from './sanitizer'

export const jsonResponse = (context: Context, body: unknown, status = 200) =>
  context.json(sanitizePublicValue(body), status as ContentfulStatusCode)

export const errorResponse = (context: Context, error: unknown) => {
  if (error instanceof AppError) {
    return context.json(
      sanitizePublicValue({
        error: {
          code: error.code,
          message: error.message,
          details: error.details
        }
      }),
      error.status as ContentfulStatusCode
    )
  }

  console.error('Unexpected application error', {
    message: error instanceof Error ? error.message : 'Unknown error'
  })

  return context.json(
    {
      error: {
        code: 'internal_error',
        message: 'Internal server error'
      }
    },
    500
  )
}
