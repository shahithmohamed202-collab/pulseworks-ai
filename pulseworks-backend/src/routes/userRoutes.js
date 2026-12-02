import { Router } from 'express'
import {
  createUser,
  deleteUser,
  getUser,
  listUsers,
  updateUser,
} from '../controllers/userController.js'
import { validateRequest } from '../middleware/validateRequest.js'
import { requireAdmin, requireAuth } from '../middleware/authenticate.js'
import {
  createUserSchema,
  updateUserSchema,
  userIdParamsSchema,
  userListQuerySchema,
} from '../validators/userValidator.js'

const router = Router()

router.use(requireAuth, requireAdmin)

router.route('/')
  .post(validateRequest({ body: createUserSchema }), createUser)
  .get(validateRequest({ query: userListQuerySchema }), listUsers)

router.route('/:id')
  .get(validateRequest({ params: userIdParamsSchema }), getUser)
  .put(validateRequest({ params: userIdParamsSchema, body: updateUserSchema }), updateUser)
  .delete(validateRequest({ params: userIdParamsSchema }), deleteUser)

export default router
