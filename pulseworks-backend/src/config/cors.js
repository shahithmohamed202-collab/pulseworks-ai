const defaultOrigins = ['http://localhost:5173', 'http://localhost:5174']

export function getAllowedOrigins(value = process.env.FRONTEND_ORIGINS) {
  const origins = (value || defaultOrigins.join(','))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  if (origins.includes('*')) {
    throw new Error('FRONTEND_ORIGINS must contain explicit origins, not a wildcard.')
  }

  if (
    process.env.NODE_ENV === 'production' &&
    origins.some((origin) => {
      try {
        const url = new URL(origin)
        return url.protocol !== 'https:' || url.origin !== origin
      } catch {
        return true
      }
    })
  ) {
    throw new Error('FRONTEND_ORIGINS must contain valid HTTPS origins in production.')
  }

  return origins
}
