import Task from '../models/Task.js'

function publicTask(task) {
  const record = task.toObject ? task.toObject() : task
  const id = String(record._id ?? record.id)
  return {
    id,
    title: record.title,
    description: record.description || '',
    category: record.category || 'Product',
    status: record.status,
    priority: record.priority,
    dueDate: record.dueDate ? new Date(record.dueDate).toISOString().slice(0, 10) : null,
    assignedTo: record.assignedTo ? String(record.assignedTo._id ?? record.assignedTo) : null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function pagination(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) }
}

export async function createTask(req, res) {
  const values = { ...req.validated.body }
  if (values.dueDate) values.dueDate = new Date(`${values.dueDate}T00:00:00.000Z`)
  const task = await Task.create(values)
  res.status(201).json({ success: true, data: publicTask(task) })
}

export async function listTasks(req, res) {
  const { page, limit, sortBy, order, ...filters } = req.validated.query
  const [tasks, total] = await Promise.all([
    Task.find(filters)
      .select('title description category status priority dueDate assignedTo createdAt updatedAt')
      .sort({ [sortBy]: order === 'asc' ? 1 : -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Task.countDocuments(filters),
  ])
  res.json({
    success: true,
    data: tasks.map(publicTask),
    pagination: pagination(page, limit, total),
  })
}

export async function getTask(req, res) {
  const task = await Task.findById(req.validated.params.id)
    .select('title description category status priority dueDate assignedTo createdAt updatedAt')
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.', errors: [] })
  }
  return res.json({ success: true, data: publicTask(task) })
}

export async function updateTask(req, res) {
  const values = { ...req.validated.body }
  if (values.dueDate) values.dueDate = new Date(`${values.dueDate}T00:00:00.000Z`)
  const task = await Task.findByIdAndUpdate(
    req.validated.params.id,
    values,
    { new: true, runValidators: true, context: 'query', strict: 'throw' },
  )
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.', errors: [] })
  }
  return res.json({ success: true, data: publicTask(task) })
}

export async function deleteTask(req, res) {
  const task = await Task.findByIdAndDelete(req.validated.params.id)
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.', errors: [] })
  }
  return res.json({ success: true, data: { id: String(task._id ?? task.id) } })
}
