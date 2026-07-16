import type { z } from 'zod'

import { badRequest } from './errors'

export const parseWithSchema = <TSchema extends z.ZodType>(
  schema: TSchema,
  value: unknown
): z.infer<TSchema> => {
  const result = schema.safeParse(value)

  if (!result.success) {
    throw badRequest('Validation error', result.error.flatten())
  }

  return result.data
}
