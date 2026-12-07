import { io } from 'socket.io-client'
import { getApiBaseUrl } from '../config/api.js'

export function connectWorkspaceSocket() {
  const apiUrl = new URL(getApiBaseUrl())
  apiUrl.pathname = apiUrl.pathname.replace(/\/api\/?$/, '') || '/'
  return io(apiUrl.origin, { withCredentials: true })
}
