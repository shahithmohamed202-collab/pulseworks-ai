import { Router } from 'express'
import {
  bootstrapAdmin,
  currentUser,
  login,
  logout,
  register,
} from '../controllers/authController.js'
import { requireAuth } from '../middleware/authenticate.js'
import { validateRequest } from '../middleware/validateRequest.js'
import {
  bootstrapAdminSchema,
  loginSchema,
  registerSchema,
} from '../validators/authValidator.js'

const router = Router()

router.post('/register', validateRequest({ body: registerSchema }), register)
router.post('/login', validateRequest({ body: loginSchema }), login)
router.post('/logout', logout)
router.get('/me', requireAuth, currentUser)
router.post('/bootstrap-admin', validateRequest({ body: bootstrapAdminSchema }), bootstrapAdmin)

export default router
