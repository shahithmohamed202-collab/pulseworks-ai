import { z } from 'zod'

const password = z.string().min(8).max(128)

export const registerSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email: z.email().trim().toLowerCase().max(254),
  password,
})

export const loginSchema = z.strictObject({
  email: z.email().trim().toLowerCase().max(254),
  password,
})

export const bootstrapAdminSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email: z.email().trim().toLowerCase().max(254),
  password,
  bootstrapSecret: z.string().min(1).max(512),
})
