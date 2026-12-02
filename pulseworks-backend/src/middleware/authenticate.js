import User from '../models/User.js'
import { authCookieName, verifyAuthToken } from '../services/authService.js'

function unauthorized(res) {
  return res.status(401).json({
    success: false,
    message: 'Authentication is required.',
    errors: [],
  })
}

export async function requireAuth(req, res, next) {
  const cookie = req.headers.cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${authCookieName()}=`))
  const token = cookie?.slice(authCookieName().length + 1)

  if (!token) return unauthorized(res)

  const claims = verifyAuthToken(token)
  if (!claims) return unauthorized(res)

  const user = await User.findById(claims.userId).select('name email role')
  if (!user) return unauthorized(res)

  req.user = {
    id: String(user._id ?? user.id),
    name: user.name,
    email: user.email,
    role: user.role === 'admin' ? 'admin' : 'member',
  }
  return next()
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Administrator access is required.',
      errors: [],
    })
  }
  return next()
}
