const prohibitedKeys = new Set(['__proto__', 'prototype', 'constructor'])

export function sanitizeInput(value, path = 'request') {
  if (typeof value === 'string') {
    const field = path.split('.').at(-1)
    return field === 'password' || field === 'bootstrapSecret' ? value : value.trim()
  }

  if (Array.isArray(value)) {
    return value.map((item, index) => sanitizeInput(item, `${path}[${index}]`))
  }

  if (value && typeof value === 'object') {
    const sanitized = {}
    for (const [key, nestedValue] of Object.entries(value)) {
      if (key.startsWith('$') || key.includes('.') || prohibitedKeys.has(key)) {
        const error = new Error(`Unsupported key in ${path}.`)
        error.status = 400
        error.code = 'UNSAFE_KEY'
        throw error
      }
      sanitized[key] = sanitizeInput(nestedValue, `${path}.${key}`)
    }
    return sanitized
  }

  return value
}
