import { z } from 'zod'

import { AuthActionEnum } from './types'

export const authContextSchema = z.object({
  workspaceId: z.string().min(1),
  userId: z.string().min(1),
  actions: z.array(z.enum(AuthActionEnum)).default([])
})
