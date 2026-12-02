import { getApiBaseUrl } from '../config/api.js'

async function authRequest(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    credentials: 'include',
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
    throw new Error('The authentication service returned an invalid response.')
  }

  if (!response.ok || result?.success !== true) {
    const error = new Error(
      typeof result?.message === 'string'
        ? result.message
        : `Authentication request failed (HTTP ${response.status}).`,
    )
    error.status = response.status
    throw error
  }
  return result.data
}

function validateUser(user) {
  if (
    !user ||
    typeof user.id !== 'string' ||
    typeof user.name !== 'string' ||
    typeof user.email !== 'string' ||
    !['admin', 'member'].includes(user.role)
  ) {
    throw new Error('The authentication service returned an invalid user.')
  }
  return { id: user.id, name: user.name, email: user.email, role: user.role }
}

export async function getCurrentUser(signal) {
  try {
    return validateUser(await authRequest('/auth/me', { signal }))
  } catch (error) {
    if (error.status === 401) return null
    throw error
  }
}

export async function login(credentials) {
  return validateUser(await authRequest('/auth/login', {
    method: 'POST',
    body: credentials,
  }))
}

export async function register(credentials) {
  return validateUser(await authRequest('/auth/register', {
    method: 'POST',
    body: credentials,
  }))
}

export async function logout() {
  await authRequest('/auth/logout', { method: 'POST' })
}
