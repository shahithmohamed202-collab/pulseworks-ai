const defaultAnalyticsApiUrl = 'https://jsonplaceholder.typicode.com/todos'
const defaultApiBaseUrl = 'http://localhost:8000/api'

export function getApiBaseUrl() {
  const configuredUrl = import.meta.env.VITE_API_BASE_URL || defaultApiBaseUrl
  let url

  try {
    url = new URL(configuredUrl)
  } catch {
    throw new Error('The application API base URL is not a valid URL.')
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('The application API base URL must use HTTP or HTTPS.')
  }

  if (import.meta.env.PROD && url.protocol !== 'https:') {
    throw new Error('The application API base URL must use HTTPS in production.')
  }

  return url.toString().replace(/\/+$/, '')
}

export function getAnalyticsApiUrl() {
  const configuredUrl = import.meta.env.VITE_ANALYTICS_API_URL || defaultAnalyticsApiUrl
  let url

  try {
    url = new URL(configuredUrl)
  } catch {
    throw new Error('The analytics API URL is not a valid URL.')
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('The analytics API URL must use HTTP or HTTPS.')
  }

  return url.toString()
}
