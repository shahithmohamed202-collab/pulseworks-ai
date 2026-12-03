import { Router } from 'express'
import {
  createTask,
  deleteTask,
  getTask,
  listTasks,
  summarizeTask,
  updateTask,
  uploadTaskAttachments,
  deleteTaskAttachmentById,
} from '../controllers/taskController.js'
import { validateRequest } from '../middleware/validateRequest.js'
import { uploadTaskAttachmentFiles } from '../middleware/taskAttachmentUpload.js'
import { requireAuth } from '../middleware/authenticate.js'
import { createUserRateLimiter } from '../middleware/userRateLimit.js'
import {
  createTaskSchema,
  taskIdParamsSchema,
  taskListQuerySchema,
  taskAttachmentParamsSchema,
  updateTaskSchema,
} from '../validators/taskValidator.js'

const router = Router()
const summarizeRateLimit = createUserRateLimiter({ limit: 10, windowMs: 60_000 })

router.use(requireAuth)

router.route('/')
  .post(validateRequest({ body: createTaskSchema }), createTask)
  .get(validateRequest({ query: taskListQuerySchema }), listTasks)

router.route('/:id')
  .get(validateRequest({ params: taskIdParamsSchema }), getTask)
  .put(validateRequest({ params: taskIdParamsSchema, body: updateTaskSchema }), updateTask)
  .delete(validateRequest({ params: taskIdParamsSchema }), deleteTask)

router.post(
  '/:id/summarize',
  validateRequest({ params: taskIdParamsSchema }),
  summarizeRateLimit,
  summarizeTask,
)

router.post(
  '/:id/attachments',
  validateRequest({ params: taskIdParamsSchema }),
  uploadTaskAttachmentFiles,
  uploadTaskAttachments,
)
router.delete(
  '/:id/attachments/:attachmentId',
  validateRequest({ params: taskAttachmentParamsSchema }),
  deleteTaskAttachmentById,
)

export default router
