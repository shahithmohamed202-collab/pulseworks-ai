import { getApiBaseUrl } from '../config/api.js'

const apiStatuses = {
  'To do': 'pending',
  'In progress': 'in-progress',
  Completed: 'completed',
}
const uiStatuses = {
  pending: 'To do',
  'in-progress': 'In progress',
  completed: 'Completed',
}
const categories = new Set(['Product', 'Design', 'Engineering', 'Marketing', 'Operations'])
const priorities = new Set(['low', 'medium', 'high'])

function mapTask(task) {
  if (
    !task ||
    typeof task.id !== 'string' ||
    typeof task.title !== 'string' ||
    !task.title.trim() ||
    typeof task.description !== 'string' ||
    !categories.has(task.category) ||
    !priorities.has(task.priority) ||
    !Object.hasOwn(uiStatuses, task.status) ||
    (task.dueDate !== null && (typeof task.dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)))
  ) {
    throw new Error('The task API returned data in an unexpected format.')
  }

  return {
    id: task.id,
    title: task.title,
    description: task.description || '',
    category: task.category || 'Product',
    priority: `${task.priority[0].toUpperCase()}${task.priority.slice(1)}`,
    status: uiStatuses[task.status],
    dueDate: task.dueDate || '',
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal,
  })

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('The task API returned an invalid response.')
  }

  if (!response.ok || result?.success !== true) {
    throw new Error(
      typeof result?.message === 'string'
        ? result.message
        : `Task request failed (HTTP ${response.status}).`,
    )
  }
  return result
}

export async function fetchTasks(signal) {
  const result = await request('/tasks?limit=100', { signal })
  if (!Array.isArray(result.data)) {
    throw new Error('The task API returned data in an unexpected format.')
  }
  return result.data.map(mapTask)
}

export async function createTask(task) {
  const result = await request('/tasks', {
    method: 'POST',
    body: {
      title: task.title,
      description: task.description,
      category: task.category,
      priority: task.priority.toLowerCase(),
      status: apiStatuses[task.status],
      dueDate: task.dueDate,
    },
  })
  return mapTask(result.data)
}

export async function updateTask(taskId, changes) {
  const body = {}
  if (changes.status) body.status = apiStatuses[changes.status]
  if (changes.title) body.title = changes.title
  if (changes.description !== undefined) body.description = changes.description
  const result = await request(`/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PUT',
    body,
  })
  return mapTask(result.data)
}

export async function deleteTask(taskId) {
  await request(`/tasks/${encodeURIComponent(taskId)}`, { method: 'DELETE' })
}
