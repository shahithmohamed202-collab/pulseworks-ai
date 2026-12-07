const defaultOrigins = ['http://localhost:5173', 'http://localhost:5174']

export function getAllowedOrigins(value = process.env.FRONTEND_ORIGINS) {
  const origins = (value || defaultOrigins.join(','))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  if (origins.includes('*')) {
    throw new Error('FRONTEND_ORIGINS must contain explicit origins, not a wildcard.')
  }

  return origins
}
