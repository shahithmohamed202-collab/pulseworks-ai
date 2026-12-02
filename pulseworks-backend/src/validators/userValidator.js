import { z } from 'zod'

const userId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ObjectId.')

export const createUserSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  email: z.email().trim().toLowerCase().max(254),
  password: z.string().min(8).max(128),
  role: z.enum(['member', 'admin']).optional().default('member'),
})

export const updateUserSchema = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  email: z.email().trim().toLowerCase().max(254).optional(),
  role: z.enum(['member', 'admin']).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required.')

export const userIdParamsSchema = z.strictObject({
  id: userId,
})

export const userListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z.enum(['createdAt', 'name', 'email']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
})
