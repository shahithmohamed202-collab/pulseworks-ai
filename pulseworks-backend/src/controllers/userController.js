import User from '../models/User.js'

function publicUser(user) {
  const record = user.toObject ? user.toObject() : user
  return {
    id: String(record._id ?? record.id),
    name: record.name,
    email: record.email,
    role: record.role,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function pagination(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) }
}

export async function createUser(req, res) {
  const user = await User.create(req.validated.body)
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
  const user = await User.findByIdAndUpdate(
    req.validated.params.id,
    req.validated.body,
    { new: true, runValidators: true, context: 'query', strict: 'throw' },
  )
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.', errors: [] })
  }
  return res.json({ success: true, data: publicUser(user) })
}

export async function deleteUser(req, res) {
  const user = await User.findByIdAndDelete(req.validated.params.id)
  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found.', errors: [] })
  }
  return res.json({ success: true, data: { id: String(user._id ?? user.id) } })
}
