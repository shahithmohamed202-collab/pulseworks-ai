import User from '../models/User.js'
import { hashPassword } from '../services/authService.js'

function controllerError(message, status, code) {
  const error = new Error(message)
  error.status = status
  error.code = code
  error.safeMessage = true
  return error
}

function publicUser(user) {
  const record = user.toObject ? user.toObject() : user
  return {
    id: String(record._id ?? record.id),
    name: record.name,
    email: record.email,
    role: record.role === 'admin' ? 'admin' : 'member',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function pagination(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) }
}

export async function createUser(req, res) {
  const { password, ...values } = req.validated.body
  const user = await User.create({ ...values, passwordHash: await hashPassword(password) })
  res.status(201).json({ success: true, data: publicUser(user) })
}

export async function listUsers(req, res) {
  const { page, limit, sortBy, order } = req.validated.query
  const [users, total] = await Promise.all([
    User.find({})
      .select('name email role createdAt updatedAt')
      .sort({ [sortBy]: order === 'asc' ? 1 : -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments({}),
  ])
  res.json({
    success: true,
    data: users.map(publicUser),
    pagination: pagination(page, limit, total),
  })
}

export async function getUser(req, res) {
  const user = await User.findById(req.validated.params.id)
    .select('name email role createdAt updatedAt')
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.', errors: [] })
  }
  return res.json({ success: true, data: publicUser(user) })
}

export async function updateUser(req, res) {
  const target = await User.findById(req.validated.params.id).select('role')
  if (!target) {
    return res.status(404).json({ success: false, message: 'User not found.', errors: [] })
  }
  const changes = req.validated.body
  if (
    target.role === 'admin' &&
    changes.role &&
    changes.role !== 'admin' &&
    await User.countDocuments({ role: 'admin' }) <= 1
  ) {
    throw controllerError('The last administrator cannot be demoted.', 409, 'LAST_ADMIN')
  }

  const user = await User.findByIdAndUpdate(
    req.validated.params.id,
    changes,
    { new: true, runValidators: true, context: 'query', strict: 'throw' },
  )
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.', errors: [] })
  }
  return res.json({ success: true, data: publicUser(user) })
}

export async function deleteUser(req, res) {
  const target = await User.findById(req.validated.params.id).select('role')
  if (!target) {
    return res.status(404).json({ success: false, message: 'User not found.', errors: [] })
  }
  if (String(target._id ?? target.id) === req.user.id) {
    throw controllerError('You cannot delete your own administrator account.', 409, 'SELF_DELETE')
  }
  if (target.role === 'admin' && await User.countDocuments({ role: 'admin' }) <= 1) {
    throw controllerError('The last administrator cannot be deleted.', 409, 'LAST_ADMIN')
  }
  const user = await User.findByIdAndDelete(req.validated.params.id)
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.', errors: [] })
  }
  return res.json({ success: true, data: { id: String(user._id ?? user.id) } })
}
