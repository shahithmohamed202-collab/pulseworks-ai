import { Server } from 'socket.io'
import User from '../models/User.js'
import WorkspaceActivity from '../models/WorkspaceActivity.js'
import WorkspaceMessage from '../models/WorkspaceMessage.js'
import { authCookieName, verifyAuthToken } from '../services/authService.js'
import { getAllowedOrigins } from '../config/cors.js'

let io

function publicActivity(activity) {
  const record = activity.toObject ? activity.toObject() : activity
  return {
    id: String(record._id ?? record.id),
    actorName: record.actorName,
    action: record.action,
    taskId: record.taskId,
    taskTitle: record.taskTitle,
    summary: record.summary,
    read: Boolean(record.read),
    createdAt: record.createdAt,
  }
}

function publicMessage(message) {
  const record = message.toObject ? message.toObject() : message
  return {
    id: String(record._id ?? record.id),
    senderId: String(record.senderId),
    senderName: record.senderName,
    text: record.text,
    createdAt: record.createdAt,
  }
}

function sessionToken(cookieHeader) {
  const prefix = `${authCookieName()}=`
  const cookie = cookieHeader
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
  return cookie?.slice(prefix.length)
}

export function attachWorkspaceSocket(server) {
  io = new Server(server, {
    cors: {
      credentials: true,
      origin(origin, callback) {
        if (!origin || getAllowedOrigins().includes(origin)) {
          callback(null, true)
        } else {
          callback(new Error('Origin is not allowed.'))
        }
      },
    },
    allowRequest(request, callback) {
      const origin = request.headers.origin
      callback(null, !origin || getAllowedOrigins().includes(origin))
    },
  })

  io.use(async (socket, next) => {
    try {
      const claims = verifyAuthToken(sessionToken(socket.handshake.headers.cookie))
      if (!claims) return next(new Error('Authentication required.'))
      const user = await User.findById(claims.userId).select('name')
      if (!user) return next(new Error('Authentication required.'))
      socket.data.user = {
        id: String(user._id ?? user.id),
        name: user.name,
      }
      return next()
    } catch (error) {
      console.error('[socket auth] Authentication failed.', {
        name: error.name || 'Error',
        code: error.code,
      })
      return next(new Error('Authentication could not be verified.'))
    }
  })

  io.on('connection', (socket) => {
    const userId = socket.data.user.id
    socket.join(userId)

    Promise.all([
      WorkspaceActivity.find({ workspaceUserId: userId })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      WorkspaceMessage.find({ workspaceUserId: userId })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
    ]).then(([activities, messages]) => {
      if (!socket.connected) return
      socket.emit('workspace:snapshot', {
        activities: activities.map(publicActivity).reverse(),
        messages: messages.map(publicMessage).reverse(),
      })
    }).catch((error) => {
      console.error('[socket workspace] Could not load workspace history.', {
        name: error.name || 'Error',
        code: error.code,
      })
      socket.emit('workspace:error', { message: 'Workspace history could not be loaded.' })
    })

    socket.on('workspace:message', async (value, acknowledge) => {
      const text = typeof value === 'string' ? value.trim() : ''
      if (!text || text.length > 1000) {
        if (typeof acknowledge === 'function') {
          acknowledge({ ok: false, message: 'Messages must contain 1 to 1000 characters.' })
        }
        return
      }

      try {
        const message = await WorkspaceMessage.create({
          workspaceUserId: userId,
          senderId: userId,
          senderName: socket.data.user.name,
          text,
        })
        const result = publicMessage(message)
        io.to(userId).emit('workspace:message', result)
        if (typeof acknowledge === 'function') acknowledge({ ok: true, message: result })
      } catch (error) {
        console.error('[socket workspace] Could not save chat message.', {
          name: error.name || 'Error',
          code: error.code,
        })
        if (typeof acknowledge === 'function') {
          acknowledge({ ok: false, message: 'The message could not be saved.' })
        }
      }
    })

    socket.on('workspace:read', async (acknowledge) => {
      try {
        await WorkspaceActivity.updateMany(
          { workspaceUserId: userId, read: false },
          { $set: { read: true } },
        )
        io.to(userId).emit('workspace:read')
        if (typeof acknowledge === 'function') acknowledge({ ok: true })
      } catch (error) {
        console.error('[socket workspace] Could not mark notifications as read.', {
          name: error.name || 'Error',
          code: error.code,
        })
        if (typeof acknowledge === 'function') {
          acknowledge({ ok: false, message: 'Notifications could not be marked as read.' })
        }
      }
    })
  })

  return io
}

export async function recordTaskActivity({ task, actor, action, summary }) {
  const taskId = String(task._id ?? task.id)
  const workspaceUserId = String(task.createdBy?._id ?? task.createdBy ?? actor.id)
  const activity = await WorkspaceActivity.create({
    workspaceUserId,
    actorId: actor.id,
    actorName: actor.name,
    action,
    taskId,
    taskTitle: task.title,
    summary,
  })
  const result = publicActivity(activity)
  io?.to(workspaceUserId).emit('workspace:activity', result)
  return result
}

export function closeWorkspaceSocket() {
  if (!io) return Promise.resolve()
  const currentIo = io
  io = undefined
  return new Promise((resolve, reject) => {
    currentIo.close((error) => (error ? reject(error) : resolve()))
  })
}
