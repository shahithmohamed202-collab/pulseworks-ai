import { z } from 'zod'

const categories = ['Product', 'Design', 'Engineering', 'Marketing', 'Operations']
const priorities = ['low', 'medium', 'high']
const statuses = ['pending', 'in-progress', 'completed']
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ObjectId.')
const attachmentParams = z.strictObject({
  id: objectId,
  attachmentId: objectId,
})

const dueDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid YYYY-MM-DD date.')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const parsed = new Date(Date.UTC(year, month - 1, day))
    return parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
  }, 'Use a valid calendar date.')

export const createTaskSchema = z.strictObject({
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).optional().default(''),
  category: z.enum(categories).optional().default('Product'),
  status: z.enum(statuses).optional().default('pending'),
  priority: z.enum(priorities).optional().default('medium'),
  dueDate: dueDate.optional(),
  assignedTo: objectId.optional(),
})

export const updateTaskSchema = z.strictObject({
  title: z.string().trim().min(1).max(80).optional(),
  description: z.string().trim().max(500).optional(),
  category: z.enum(categories).optional(),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  dueDate: z.union([dueDate, z.null()]).optional(),
  assignedTo: z.union([objectId, z.null()]).optional(),
}).refine((value) => Object.keys(value).length > 0, 'At least one field is required.')

export const taskIdParamsSchema = z.strictObject({
  id: objectId,
})

export const taskAttachmentParamsSchema = attachmentParams

export const taskListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  category: z.enum(categories).optional(),
  sortBy: z.enum(['createdAt', 'dueDate', 'title', 'status', 'priority']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
})
