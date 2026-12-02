import AdminBootstrap from '../models/AdminBootstrap.js'
import User from '../models/User.js'
import {
  authCookieName,
  authCookieClearOptions,
  authCookieOptions,
  authServiceError,
  hashPassword,
  safeCompareSecret,
  signAuthToken,
  verifyPassword,
} from '../services/authService.js'

const dummyPasswordHash = [
  'scrypt',
  '16384',
  '8',
  '1',
  Buffer.alloc(16).toString('base64url'),
  Buffer.alloc(64).toString('base64url'),
].join('$')

function publicUser(user) {
  const record = user.toObject ? user.toObject() : user
  return {
    id: String(record._id ?? record.id),
    name: record.name,
    email: record.email,
    role: record.role === 'admin' ? 'admin' : 'member',
  }
}

function setSessionCookie(res, user) {
  res.cookie(authCookieName(), signAuthToken(user._id ?? user.id), authCookieOptions())
}

export async function register(req, res) {
  const { name, email, password } = req.validated.body
  const user = await User.create({
    name,
    email,
    passwordHash: await hashPassword(password),
    role: 'member',
  })
  setSessionCookie(res, user)
  return res.status(201).json({ success: true, data: publicUser(user) })
}

export async function login(req, res) {
  const { email, password } = req.validated.body
  const user = await User.findOne({ email }).select('+passwordHash name email role')
  const validPassword = await verifyPassword(
    password,
    user?.passwordHash || dummyPasswordHash,
  )

  if (!user || !validPassword) {
    return res.status(401).json({
      success: false,
      message: 'Email or password is incorrect.',
      errors: [],
    })
  }

  setSessionCookie(res, user)
  return res.json({ success: true, data: publicUser(user) })
}

export async function logout(_req, res) {
  res.clearCookie(authCookieName(), authCookieClearOptions())
  return res.json({ success: true, data: { loggedOut: true } })
}

export async function currentUser(req, res) {
  return res.json({ success: true, data: req.user })
}

export async function bootstrapAdmin(req, res) {
  const configuredSecret = process.env.ADMIN_BOOTSTRAP_SECRET
  if (!configuredSecret || Buffer.byteLength(configuredSecret) < 32) {
    throw authServiceError('Admin bootstrap is not configured.', 503, 'ADMIN_BOOTSTRAP_NOT_CONFIGURED')
  }

  if (!safeCompareSecret(req.validated.body.bootstrapSecret, configuredSecret)) {
    return res.status(401).json({
      success: false,
      message: 'Admin bootstrap credentials are invalid.',
      errors: [],
    })
  }

  const existingAdmin = await User.exists({ role: 'admin' })
  if (existingAdmin) {
    return res.status(409).json({
      success: false,
      message: 'An administrator already exists.',
      errors: [],
    })
  }

  let claim
  try {
    claim = await AdminBootstrap.findOneAndUpdate(
      { _id: 'initial-admin', completedAt: { $exists: false } },
      { $set: { completedAt: new Date() } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    )
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Admin bootstrap has already been used.',
        errors: [],
      })
    }
    throw error
  }
  if (!claim) {
    return res.status(409).json({
      success: false,
      message: 'Admin bootstrap has already been used.',
      errors: [],
    })
  }

  const adminCount = await User.countDocuments({ role: 'admin' })
  if (adminCount) {
    return res.status(409).json({
      success: false,
      message: 'An administrator already exists.',
      errors: [],
    })
  }

  try {
    const { name, email, password } = req.validated.body
    const user = await User.create({
      name,
      email,
      passwordHash: await hashPassword(password),
      role: 'admin',
    })
    setSessionCookie(res, user)
    return res.status(201).json({ success: true, data: publicUser(user) })
  } catch (error) {
    await AdminBootstrap.deleteOne({ _id: 'initial-admin' })
    throw error
  }
}
