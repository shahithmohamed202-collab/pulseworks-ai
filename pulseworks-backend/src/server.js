import 'dotenv/config'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createApp } from './app.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'
import { attachWorkspaceSocket, closeWorkspaceSocket } from './realtime/workspaceSocket.js'

let server
let shuttingDown = false

export async function startServer() {
  await connectDatabase()
  const app = createApp()
  const httpServer = createServer(app)
  const port = Number(process.env.PORT || 8000)

  try {
    server = await new Promise((resolve, reject) => {
      const listener = httpServer.listen(port, () => resolve(listener))
      listener.once('error', reject)
    })
    attachWorkspaceSocket(server)
  } catch {
    await closeWorkspaceSocket()
    await disconnectDatabase()
    throw new Error('HTTP server failed to start. Check that PORT is available.')
  }
  console.info(`PulseWorks API listening on port ${port}.`)
  return server
}

export async function shutdown(signal = 'shutdown') {
  if (shuttingDown) return
  shuttingDown = true
  console.info(`Shutting down (${signal}).`)

  try {
    if (server) {
      await closeWorkspaceSocket()
    }
  } catch {
    console.error('Graceful shutdown failed.')
    process.exitCode = 1
  } finally {
    try {
      await disconnectDatabase()
    } catch {
      console.error('Database shutdown failed.')
      process.exitCode = 1
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  startServer().catch((error) => {
    console.error(`PulseWorks API startup failed: ${error.message}`)
    process.exitCode = 1
  })

  process.once('SIGINT', () => shutdown('SIGINT'))
  process.once('SIGTERM', () => shutdown('SIGTERM'))
}
