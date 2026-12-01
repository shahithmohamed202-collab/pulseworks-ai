import { Router } from 'express'
import {
  createTask,
  deleteTask,
  getTask,
  listTasks,
  updateTask,
} from '../controllers/taskController.js'
import { validateRequest } from '../middleware/validateRequest.js'
import {
  createTaskSchema,
  taskIdParamsSchema,
  taskListQuerySchema,
  updateTaskSchema,
} from '../validators/taskValidator.js'

const router = Router()

router.route('/')
  .post(validateRequest({ body: createTaskSchema }), createTask)
  .get(validateRequest({ query: taskListQuerySchema }), listTasks)

router.route('/:id')
  .get(validateRequest({ params: taskIdParamsSchema }), getTask)
  .put(validateRequest({ params: taskIdParamsSchema, body: updateTaskSchema }), updateTask)
  .delete(validateRequest({ params: taskIdParamsSchema }), deleteTask)

export default router
