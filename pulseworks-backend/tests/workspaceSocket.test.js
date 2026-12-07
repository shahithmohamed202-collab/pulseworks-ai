import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { io as createSocketClient } from 'socket.io-client'
import { signAuthToken } from '../src/services/authService.js'

const mocks = vi.hoisted(() => ({
  User: {
    findById: vi.fn(),
  },
  WorkspaceActivity: {
    find: vi.fn(),
    updateMany: vi.fn(),
  },
  WorkspaceMessage: {
    find: vi.fn(),
    create: vi.fn(),
  },
}))

vi.mock('../src/models/User.js', () => ({ default: mocks.User }))
vi.mock('../src/models/WorkspaceActivity.js', () => ({ default: mocks.WorkspaceActivity }))
vi.mock('../src/models/WorkspaceMessage.js', () => ({ default: mocks.WorkspaceMessage }))

import {
  attachWorkspaceSocket,
  closeWorkspaceSocket,
} from '../src/realtime/workspaceSocket.js'

const userId = '64b000000000000000000099'
const activityId = '64b000000000000000000011'
const messageId = '64b000000000000000000022'
const savedClients = new Set()
let server
let url

function historyQuery(value) {
  const query = {
    sort: vi.fn(() => query),
    limit: vi.fn(() => query),
    lean: vi.fn(() => Promise.resolve(value)),
  }
  return query
}

function clientWith(options = {}) {
  const client = createSocketClient(url, {
    transports: ['websocket'],
    reconnection: false,
    timeout: 3000,
    ...options,
  })
  savedClients.add(client)
  return client
}

async function connect(client) {
  await new Promise((resolve, reject) => {
    client.once('connect', resolve)
    client.once('connect_error', reject)
  })
}

beforeEach(async () => {
  vi.clearAllMocks()
  process.env.JWT_SECRET = 'test-jwt-secret-with-at-least-thirty-two-characters'
  process.env.FRONTEND_ORIGINS = 'http://localhost:5173'

  mocks.User.findById.mockReturnValue({
    select: vi.fn().mockResolvedValue({ _id: userId, name: 'Alex Member' }),
  })
  mocks.WorkspaceActivity.find.mockReturnValue(historyQuery([{
    _id: activityId,
    actorName: 'Alex Member',
    action: 'created',
    taskId: activityId,
    taskTitle: 'Plan release',
    summary: 'created a task',
    read: false,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
  }]))
  mocks.WorkspaceMessage.find.mockReturnValue(historyQuery([]))
  mocks.WorkspaceMessage.create.mockImplementation(async (values) => ({
    _id: messageId,
    createdAt: new Date('2026-12-02T00:00:00.000Z'),
    ...values,
  }))
  mocks.WorkspaceActivity.updateMany.mockResolvedValue({ modifiedCount: 1 })

  server = createServer()
  attachWorkspaceSocket(server)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${server.address().port}`
})

afterEach(async () => {
  for (const client of savedClients) client.disconnect()
  savedClients.clear()
  await closeWorkspaceSocket()
})

describe('authenticated workspace sockets', () => {
  it('rejects clients without a valid session cookie', async () => {
    const client = clientWith()
    const [error] = await once(client, 'connect_error')
    expect(error.message).toBe('Authentication required.')
    expect(mocks.User.findById).not.toHaveBeenCalled()
  })

  it('loads private history, persists chat, and marks notifications read', async () => {
    const token = signAuthToken(userId)
    const client = clientWith({
      extraHeaders: {
        Cookie: `pulseworks_session=${token}`,
        Origin: 'http://localhost:5173',
      },
    })
    const snapshotPromise = once(client, 'workspace:snapshot')
    await connect(client)
    const [snapshot] = await snapshotPromise

    expect(snapshot.activities).toHaveLength(1)
    expect(snapshot.activities[0]).toMatchObject({
      id: activityId,
      taskTitle: 'Plan release',
      read: false,
    })
    expect(snapshot.messages).toEqual([])
    expect(mocks.WorkspaceActivity.find).toHaveBeenCalledWith({ workspaceUserId: userId })
    expect(mocks.WorkspaceMessage.find).toHaveBeenCalledWith({ workspaceUserId: userId })

    const messageEvent = once(client, 'workspace:message')
    const acknowledgement = new Promise((resolve) => {
      client.emit('workspace:message', '  Ready for review  ', resolve)
    })
    const [[message], response] = await Promise.all([messageEvent, acknowledgement])
    expect(mocks.WorkspaceMessage.create).toHaveBeenCalledWith({
      workspaceUserId: userId,
      senderId: userId,
      senderName: 'Alex Member',
      text: 'Ready for review',
    })
    expect(message).toMatchObject({ id: messageId, text: 'Ready for review' })
    expect(response).toMatchObject({ ok: true, message: { id: messageId } })

    const readEvent = once(client, 'workspace:read')
    const readResponse = new Promise((resolve) => client.emit('workspace:read', resolve))
    await Promise.all([readEvent, readResponse])
    expect(mocks.WorkspaceActivity.updateMany).toHaveBeenCalledWith(
      { workspaceUserId: userId, read: false },
      { $set: { read: true } },
    )
  })

  it('rejects websocket handshakes from unlisted origins', async () => {
    const client = clientWith({
      extraHeaders: {
        Cookie: `pulseworks_session=${signAuthToken(userId)}`,
        Origin: 'https://untrusted.example',
      },
    })
    const [error] = await once(client, 'connect_error')
    expect(error.message).not.toBe('Authentication required.')
    expect(mocks.User.findById).not.toHaveBeenCalled()
  })
})
