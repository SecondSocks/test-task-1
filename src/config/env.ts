import { z } from 'zod'

const envSchema = z.object({
  DATABASE_URL: z.string().url().default('postgres://approval:approval@localhost:5432/approval_service'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000)
})

export const env = envSchema.parse(process.env)

export type TEnv = typeof env
