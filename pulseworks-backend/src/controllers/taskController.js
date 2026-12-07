import Task from '../models/Task.js'
import {
  deleteTaskAttachment,
  deleteUploadedAttachments,
  uploadTaskAttachment,
} from '../services/taskAttachmentService.js'
import { generateTaskSummary } from '../services/taskSummarizerService.js'
import { recordTaskActivity } from '../realtime/workspaceSocket.js'

function controllerError(message, status, code) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function publicAttachment(attachment) {
  return {
    id: String(attachment._id ?? attachment.id),
    url: attachment.url,
    publicId: attachment.publicId,
    originalName: attachment.originalName,
    format: attachment.format,
    bytes: attachment.bytes,
    uploadedAt: attachment.uploadedAt,
  }
}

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
    attachments: (record.attachments || []).map(publicAttachment),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
}

function pagination(page, limit, total) {
  return { page, limit, total, totalPages: Math.ceil(total / limit) }
}

function taskAccessFilter(user, filter = {}) {
  return user.role === 'admin' ? filter : { ...filter, createdBy: user.id }
}

export async function createTask(req, res) {
  const values = { ...req.validated.body }
  if (values.dueDate) values.dueDate = new Date(`${values.dueDate}T00:00:00.000Z`)
  values.createdBy = req.user.id
  const task = await Task.create(values)
  await recordTaskActivity({
    task,
    actor: req.user,
    action: 'created',
    summary: 'created a task',
  })
  res.status(201).json({ success: true, data: publicTask(task) })
}

export async function listTasks(req, res) {
  const { page, limit, sortBy, order, ...filters } = req.validated.query
  const accessFilter = taskAccessFilter(req.user, filters)
  const [tasks, total] = await Promise.all([
    Task.find(accessFilter)
      .select('title description category status priority dueDate assignedTo attachments createdBy createdAt updatedAt')
      .sort({ [sortBy]: order === 'asc' ? 1 : -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Task.countDocuments(accessFilter),
  ])
  res.json({
    success: true,
    data: tasks.map(publicTask),
    pagination: pagination(page, limit, total),
  })
}

export async function getTask(req, res) {
  const task = await Task.findOne(taskAccessFilter(req.user, { _id: req.validated.params.id }))
    .select('title description category status priority dueDate assignedTo attachments createdBy createdAt updatedAt')
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.', errors: [] })
  }
  return res.json({ success: true, data: publicTask(task) })
}

export async function summarizeTask(req, res) {
  const task = await Task.findOne(
    taskAccessFilter(req.user, { _id: req.validated.params.id }),
  ).select('title description category priority dueDate')
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.', errors: [] })
  }

  const summary = await generateTaskSummary(task)
  return res.json({ success: true, data: { summary } })
}

export async function updateTask(req, res) {
  const values = { ...req.validated.body }
  if (values.dueDate) values.dueDate = new Date(`${values.dueDate}T00:00:00.000Z`)
  const task = await Task.findOneAndUpdate(
    taskAccessFilter(req.user, { _id: req.validated.params.id }),
    values,
    { new: true, runValidators: true, context: 'query', strict: 'throw' },
  )
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.', errors: [] })
  }
  await recordTaskActivity({
    task,
    actor: req.user,
    action: 'updated',
    summary: values.status ? `changed the status to ${values.status}` : 'updated a task',
  })
  return res.json({ success: true, data: publicTask(task) })
}

export async function deleteTask(req, res) {
  const task = await Task.findOne(
    taskAccessFilter(req.user, { _id: req.validated.params.id }),
  ).select('attachments title createdBy')
  if (!task) {
    return res.status(404).json({ success: false, message: 'Task not found.', errors: [] })
  }

  if (task.attachments?.length) {
    await Promise.all(task.attachments.map((attachment) => deleteTaskAttachment(attachment.publicId)))
  }

  const deletedTask = await Task.findOneAndDelete(
    taskAccessFilter(req.user, { _id: req.validated.params.id }),
  )
  if (!deletedTask) {
    return res.status(404).json({ success: false, message: 'Task not found.', errors: [] })
  }
  await recordTaskActivity({
    task: deletedTask,
    actor: req.user,
    action: 'deleted',
    summary: 'deleted a task',
  })
  return res.json({ success: true, data: { id: String(deletedTask._id ?? deletedTask.id) } })
}

export async function uploadTaskAttachments(req, res) {
  const taskId = req.validated.params.id
  const task = await Task.findOne(taskAccessFilter(req.user, { _id: taskId }))
    .select('attachments')
  if (!task) {
    throw controllerError('Task not found.', 404, 'TASK_NOT_FOUND')
  }

  if ((task.attachments?.length || 0) + req.validatedAttachmentFiles.length > 5) {
    throw controllerError('A task can have at most 5 attachments.', 400, 'ATTACHMENT_LIMIT')
  }

  const uploaded = []
  try {
    for (const file of req.validatedAttachmentFiles) {
      uploaded.push(await uploadTaskAttachment(file))
    }
  } catch (error) {
    const cleaned = uploaded.length ? await deleteUploadedAttachments(uploaded) : true
    if (!cleaned) {
      throw controllerError(
        'Cloudinary upload failed and cleanup was incomplete. Contact support with this request time.',
        500,
        'ATTACHMENT_CLEANUP_FAILED',
      )
    }
    throw error
  }

  let updatedTask
  try {
    updatedTask = await Task.findOneAndUpdate(
      taskAccessFilter(req.user, { _id: taskId, 'attachments.4': { $exists: false } }),
      { $push: { attachments: { $each: uploaded } } },
      { new: true, runValidators: true, strict: 'throw' },
    )
    if (!updatedTask) {
      const taskStillExists = await Task.exists(taskAccessFilter(req.user, { _id: taskId }))
      throw controllerError(
        taskStillExists ? 'A task can have at most 5 attachments.' : 'Task not found.',
        taskStillExists ? 400 : 404,
        taskStillExists ? 'ATTACHMENT_LIMIT' : 'TASK_NOT_FOUND',
      )
    }
  } catch (error) {
    const cleaned = uploaded.length ? await deleteUploadedAttachments(uploaded) : true
    if (!cleaned) {
      throw controllerError(
        'Attachment persistence failed and Cloudinary cleanup was incomplete. Contact support with this request time.',
        500,
        'ATTACHMENT_CLEANUP_FAILED',
      )
    }
    throw error
  }

  await recordTaskActivity({
    task: updatedTask,
    actor: req.user,
    action: 'updated',
    summary: `added ${uploaded.length === 1 ? 'an attachment' : 'attachments'}`,
  })

  return res.status(201).json({
    success: true,
    data: publicTask(updatedTask),
  })
}

export async function deleteTaskAttachmentById(req, res) {
  const { id: taskId, attachmentId } = req.validated.params
  const task = await Task.findOne({
    ...taskAccessFilter(req.user, { _id: taskId }),
    'attachments._id': attachmentId,
  }).select('attachments')

  if (!task) {
    const taskExists = await Task.exists(taskAccessFilter(req.user, { _id: taskId }))
    return res.status(404).json({
      success: false,
      message: taskExists ? 'Attachment not found.' : 'Task not found.',
      errors: [],
    })
  }

  const attachment = task.attachments.find((entry) => String(entry._id ?? entry.id) === attachmentId)
  if (!attachment) {
    return res.status(404).json({ success: false, message: 'Attachment not found.', errors: [] })
  }

  await deleteTaskAttachment(attachment.publicId)
  const updatedTask = await Task.findOneAndUpdate(
    taskAccessFilter(req.user, { _id: taskId, 'attachments._id': attachmentId }),
    { $pull: { attachments: { _id: attachmentId } } },
    { new: true, runValidators: true, strict: 'throw' },
  )

  if (!updatedTask) {
    throw controllerError(
      'Cloudinary deleted the attachment, but its task metadata could not be updated. Retry the deletion.',
      500,
      'ATTACHMENT_METADATA_DELETE_FAILED',
    )
  }

  await recordTaskActivity({
    task: updatedTask,
    actor: req.user,
    action: 'updated',
    summary: 'removed an attachment',
  })

  return res.json({ success: true, data: publicTask(updatedTask) })
}
