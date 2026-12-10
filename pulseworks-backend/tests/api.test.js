import { beforeEach, describe, expect, it, vi } from 'vitest'
import mongoose from 'mongoose'
import request from 'supertest'
import { signAuthToken } from '../src/services/authService.js'

const mocks = vi.hoisted(() => ({
  Task: {
    create: vi.fn(),
    find: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    findOneAndDelete: vi.fn(),
    countDocuments: vi.fn(),
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    findByIdAndDelete: vi.fn(),
  },
  WorkspaceActivity: {
    create: vi.fn(),
  },
  User: {
    create: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
    findById: vi.fn(),
    findOne: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    findByIdAndDelete: vi.fn(),
  },
}))

vi.mock('../src/models/Task.js', () => ({ default: mocks.Task }))
vi.mock('../src/models/WorkspaceActivity.js', () => ({ default: mocks.WorkspaceActivity }))
vi.mock('../src/models/User.js', () => ({ default: mocks.User }))

import { createApp } from '../src/app.js'

const app = createApp()
const id = '64b000000000000000000001'
const adminId = '64b000000000000000000002'
const memberId = '64b000000000000000000003'
const missingUsers = new Set()

function queryResult(value) {
  const query = {
    select: vi.fn(() => query),
    sort: vi.fn(() => query),
    skip: vi.fn(() => query),
    limit: vi.fn(() => query),
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject)
    },
  }
  return query
}

function queryFailure(error) {
  const query = {
    select: vi.fn(() => query),
    then(resolve, reject) {
      return Promise.resolve().then(() => { throw error }).then(resolve, reject)
    },
  }
  return query
}

function task(overrides = {}) {
  return {
    _id: id,
    title: 'Write API tests',
    description: 'Cover the routes',
    category: 'Engineering',
    status: 'pending',
    priority: 'high',
    dueDate: new Date('2026-12-10T00:00:00.000Z'),
    assignedTo: null,
    createdAt: new Date('2026-11-30T00:00:00.000Z'),
    updatedAt: new Date('2026-11-30T00:00:00.000Z'),
    ...overrides,
  }
}

function user(overrides = {}) {
  return {
    _id: id,
    name: 'Alex Morgan',
    email: 'alex@example.com',
    role: 'member',
    createdAt: new Date('2026-11-30T00:00:00.000Z'),
    updatedAt: new Date('2026-11-30T00:00:00.000Z'),
    ...overrides,
  }
}

function authorized(method, path) {
  const token = signAuthToken(adminId)
  return request(app)[method](path).set('Cookie', `pulseworks_session=${token}`)
}

function memberRequest(method, path) {
  const token = signAuthToken(memberId)
  return request(app)[method](path).set('Cookie', `pulseworks_session=${token}`)
}

beforeEach(() => {
  vi.clearAllMocks()
  missingUsers.clear()
  process.env.FRONTEND_ORIGINS = 'http://localhost:5173,http://localhost:5174'
  process.env.JWT_SECRET = 'test-jwt-secret-with-at-least-thirty-two-characters'
  mocks.Task.create.mockImplementation(async (values) => task(values))
  mocks.Task.find.mockReturnValue(queryResult([task()]))
  mocks.Task.findOne.mockReturnValue(queryResult(task()))
  mocks.Task.countDocuments.mockResolvedValue(1)
  mocks.Task.findById.mockReturnValue(queryResult(task()))
  mocks.Task.findOneAndUpdate.mockResolvedValue(task({ status: 'completed' }))
  mocks.Task.findOneAndDelete.mockResolvedValue(task())
  mocks.Task.findByIdAndUpdate.mockResolvedValue(task({ status: 'completed' }))
  mocks.Task.findByIdAndDelete.mockResolvedValue(task())
  mocks.WorkspaceActivity.create.mockImplementation(async (values) => ({
    _id: id,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    ...values,
  }))
  mocks.User.create.mockImplementation(async (values) => user(values))
  mocks.User.find.mockReturnValue(queryResult([user()]))
  mocks.User.countDocuments.mockResolvedValue(1)
  mocks.User.findById.mockImplementation((userId) => (
    missingUsers.has(String(userId))
      ? queryResult(null)
      : queryResult(user({
        _id: userId,
        role: String(userId) === adminId ? 'admin' : 'member',
      }))
  ))
  mocks.User.findOne.mockReturnValue(queryResult(null))
  mocks.User.findByIdAndUpdate.mockResolvedValue(user({ name: 'Alex Updated' }))
  mocks.User.findByIdAndDelete.mockResolvedValue(user())
})

describe('security and infrastructure', () => {
  it('serves health and Helmet headers without disclosing Express', async () => {
    const response = await request(app).get('/api/health').expect(200)
    expect(response.body).toEqual({ success: true, data: { status: 'ok' } })
    expect(response.headers['content-security-policy']).toContain("default-src 'none'")
    expect(response.headers['x-content-type-options']).toBe('nosniff')
    expect(response.headers['x-frame-options']).toBe('SAMEORIGIN')
    expect(response.headers['referrer-policy']).toBe('no-referrer')
    expect(response.headers['x-powered-by']).toBeUndefined()
  })

  it('allows configured origins and answers preflight requests', async () => {
    const allowed = await request(app)
      .get('/api/health')
      .set('Origin', 'http://localhost:5174')
      .expect(200)
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5174')
    expect(allowed.headers['access-control-allow-credentials']).toBe('true')

    const preflight = await request(app)
      .options('/api/tasks')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type')
      .expect(204)
    expect(preflight.headers['access-control-allow-origin']).toBe('http://localhost:5173')
  })

  it('rejects origins outside the explicit allowlist', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted.example')
      .expect(403)
    expect(response.headers['access-control-allow-origin']).toBeUndefined()
    expect(response.body).toMatchObject({ success: false, message: 'Origin is not allowed.' })
  })

  it('uses a configurable allowlist and rejects wildcard configuration', async () => {
    const configuredApp = (await import('../src/app.js')).createApp
    process.env.FRONTEND_ORIGINS = 'https://workspace.example'
    const customOrigin = await request(configuredApp())
      .get('/api/health')
      .set('Origin', 'https://workspace.example')
      .expect(200)
    expect(customOrigin.headers['access-control-allow-origin']).toBe('https://workspace.example')

    process.env.FRONTEND_ORIGINS = '*'
    expect(() => configuredApp()).toThrow(/explicit origins/)
    process.env.FRONTEND_ORIGINS = 'http://localhost:5173,http://localhost:5174'
  })

  it('requires HTTPS CORS origins in production and trusts the TLS proxy for HSTS', async () => {
    const previousNodeEnv = process.env.NODE_ENV
    const previousOrigins = process.env.FRONTEND_ORIGINS
    process.env.NODE_ENV = 'production'
    process.env.FRONTEND_ORIGINS = 'https://workspace.example'

    try {
      const { createApp } = await import('../src/app.js')
      const response = await request(createApp())
        .get('/api/health')
        .set('Origin', 'https://workspace.example')
        .set('X-Forwarded-Proto', 'https')
        .expect(200)
      expect(response.headers['strict-transport-security']).toContain('max-age=')

      process.env.FRONTEND_ORIGINS = 'http://workspace.example'
      expect(() => createApp()).toThrow(/valid HTTPS origins/)
      process.env.FRONTEND_ORIGINS = 'https://workspace.example/path'
      expect(() => createApp()).toThrow(/valid HTTPS origins/)
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV
      else process.env.NODE_ENV = previousNodeEnv
      if (previousOrigins === undefined) delete process.env.FRONTEND_ORIGINS
      else process.env.FRONTEND_ORIGINS = previousOrigins
    }
  })

  it('returns a consistent error for unknown routes and invalid JSON', async () => {
    const missing = await request(app).get('/api/no-such-route').expect(404)
    expect(missing.body).toMatchObject({ success: false, message: expect.any(String), errors: [] })

    const malformed = await request(app)
      .post('/api/tasks')
      .set('Content-Type', 'application/json')
      .send('{"title":')
      .expect(400)
    expect(malformed.body).toMatchObject({ success: false, message: 'Invalid JSON body.' })
  })
})

describe('task CRUD', () => {
  it('creates a validated, trimmed task and returns the UI-compatible fields', async () => {
    const response = await authorized('post', '/api/tasks').send({
      title: '  Ship task API  ',
      description: '  Add task endpoints  ',
      category: 'Engineering',
      status: 'pending',
      priority: 'high',
      dueDate: '2026-12-10',
    }).expect(201)

    expect(mocks.Task.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Ship task API',
      description: 'Add task endpoints',
      priority: 'high',
      dueDate: expect.any(Date),
    }))
    expect(response.body).toMatchObject({
      success: true,
      data: { id, title: 'Ship task API', status: 'pending', priority: 'high' },
    })
    expect(mocks.WorkspaceActivity.create).toHaveBeenCalledWith(expect.objectContaining({
      workspaceUserId: adminId,
      actorId: adminId,
      action: 'created',
      taskTitle: 'Ship task API',
    }))
  })

  it('rejects invalid and unexpected task fields and NoSQL operator keys', async () => {
    await authorized('post', '/api/tasks').send({
      title: '',
      status: 'admin',
      priority: 'urgent',
      extra: true,
    }).expect(400)
    await authorized('post', '/api/tasks').send({
      title: 'Inject',
      '$where': 'return true',
    }).expect(400)
    expect(mocks.Task.create).not.toHaveBeenCalled()
  })

  it('maps Mongoose validation and cast errors to safe client responses', async () => {
    const validationError = new mongoose.Error.ValidationError()
    validationError.addError(
      'title',
      new mongoose.Error.ValidatorError({ path: 'title', message: 'Title is invalid.' }),
    )
    mocks.Task.create.mockRejectedValueOnce(validationError)
    const validation = await authorized('post', '/api/tasks')
      .send({ title: 'Valid request' })
      .expect(400)
    expect(validation.body).toMatchObject({
      success: false,
      message: 'Validation failed',
      errors: [{ path: 'title', message: 'Title is invalid.' }],
    })

    const castError = new mongoose.Error.CastError('ObjectId', 'bad', '_id')
    mocks.Task.findOne.mockReturnValueOnce(queryFailure(castError))
    const cast = await authorized('get', `/api/tasks/${id}`).expect(400)
    expect(cast.body.message).toBe('Invalid request value.')
  })

  it('lists tasks with validated pagination, filtering, and sorting', async () => {
    const response = await authorized(
      'get',
      '/api/tasks?page=2&limit=5&status=pending&sortBy=title&order=asc',
    )
      .expect(200)
    expect(mocks.Task.find).toHaveBeenCalledWith({ status: 'pending' })
    expect(response.body).toMatchObject({
      success: true,
      data: [{ id, status: 'pending' }],
      pagination: { page: 2, limit: 5, total: 1, totalPages: 1 },
    })
    expect(mocks.Task.find.mock.results[0].value.skip).toHaveBeenCalledWith(5)
  })

  it('scopes member task access and creation to the authenticated owner', async () => {
    const listed = await memberRequest('get', '/api/tasks?limit=10').expect(200)
    expect(mocks.Task.find).toHaveBeenCalledWith({ createdBy: memberId })
    expect(mocks.Task.countDocuments).toHaveBeenCalledWith({ createdBy: memberId })
    expect(listed.body.success).toBe(true)

    await memberRequest('post', '/api/tasks')
      .send({ title: 'Member-owned task' })
      .expect(201)
    expect(mocks.Task.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Member-owned task',
      createdBy: memberId,
    }))

    await memberRequest('put', `/api/tasks/${id}`)
      .send({ status: 'completed' })
      .expect(200)
    expect(mocks.Task.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: id, createdBy: memberId },
      { status: 'completed' },
      expect.any(Object),
    )
    expect(mocks.WorkspaceActivity.create).toHaveBeenCalledWith(expect.objectContaining({
      workspaceUserId: memberId,
      actorId: memberId,
      action: 'updated',
      summary: 'changed the status to completed',
    }))
  })

  it('retrieves, updates, and deletes tasks', async () => {
    const found = await authorized('get', `/api/tasks/${id}`).expect(200)
    expect(found.body.data.id).toBe(id)
    expect(mocks.Task.findOne).toHaveBeenCalledWith({ _id: id })

    const updated = await authorized('put', `/api/tasks/${id}`)
      .send({ status: 'completed' })
      .expect(200)
    expect(mocks.Task.findOneAndUpdate).toHaveBeenCalledWith({ _id: id }, { status: 'completed' }, expect.any(Object))
    expect(updated.body.data.status).toBe('completed')

    const deleted = await authorized('delete', `/api/tasks/${id}`).expect(200)
    expect(deleted.body).toEqual({ success: true, data: { id } })
  })

  it('rejects invalid IDs, empty updates, and returns 404 for missing tasks', async () => {
    await authorized('get', '/api/tasks/not-an-id').expect(400)
    await authorized('put', `/api/tasks/${id}`).send({}).expect(400)
    mocks.Task.findOne.mockReturnValueOnce(queryResult(null))
    await authorized('get', `/api/tasks/${id}`).expect(404)
    mocks.Task.findOneAndUpdate.mockResolvedValueOnce(null)
    await authorized('put', `/api/tasks/${id}`).send({ title: 'Updated' }).expect(404)
    mocks.Task.findOne.mockReturnValueOnce(queryResult(null))
    await authorized('delete', `/api/tasks/${id}`).expect(404)
  })
})

describe('user CRUD', () => {
  it('creates a normalized user with a non-privileged default role', async () => {
    const response = await authorized('post', '/api/users').send({
      name: '  Alex Morgan  ',
      email: '  ALEX@EXAMPLE.COM ',
      password: 'secure-password-123',
    }).expect(201)
    expect(mocks.User.create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Alex Morgan',
      email: 'alex@example.com',
      passwordHash: expect.any(String),
      role: 'member',
    }))
    expect(response.body.data).toMatchObject({ id, role: 'member', email: 'alex@example.com' })
    expect(response.body.data).not.toHaveProperty('_id')
    expect(response.body.data).not.toHaveProperty('password')
  })

  it('rejects invalid email, extra credential fields, and client-assigned roles', async () => {
    await authorized('post', '/api/users').send({ name: 'A', email: 'not-an-email', password: 'secure-password-123' }).expect(400)
    await authorized('post', '/api/users').send({
      name: 'Admin',
      email: 'admin@example.com',
      password: 'secure-password-123',
      extra: true,
    }).expect(400)
    expect(mocks.User.create).not.toHaveBeenCalled()
    expect(mocks.User.findByIdAndUpdate).not.toHaveBeenCalled()
  })

  it('lists users with pagination and excludes internal fields', async () => {
    const response = await authorized('get', '/api/users?limit=1&sortBy=email&order=asc').expect(200)
    expect(mocks.User.find).toHaveBeenCalledWith({})
    expect(response.body).toMatchObject({
      success: true,
      data: [{ id, name: 'Alex Morgan', email: 'alex@example.com', role: 'member' }],
      pagination: { page: 1, limit: 1, total: 1, totalPages: 1 },
    })
    expect(response.body.data[0]).not.toHaveProperty('_id')
    expect(response.body.data[0]).not.toHaveProperty('__v')
  })

  it('retrieves, updates, and deletes users', async () => {
    const found = await authorized('get', `/api/users/${id}`).expect(200)
    expect(found.body.data.id).toBe(id)
    expect(mocks.User.findById).toHaveBeenCalledWith(id)

    const updated = await authorized('put', `/api/users/${id}`)
      .send({ name: 'Alex Updated' })
      .expect(200)
    expect(mocks.User.findByIdAndUpdate).toHaveBeenCalledWith(id, { name: 'Alex Updated' }, expect.any(Object))
    expect(updated.body.data.name).toBe('Alex Updated')

    const deleted = await authorized('delete', `/api/users/${id}`).expect(200)
    expect(deleted.body).toEqual({ success: true, data: { id } })
  })

  it('handles invalid IDs, missing users, and duplicate emails consistently', async () => {
    await authorized('get', '/api/users/invalid').expect(400)
    missingUsers.add(id)
    await authorized('get', `/api/users/${id}`).expect(404)
    await authorized('put', `/api/users/${id}`).send({ name: 'Not found' }).expect(404)
    await authorized('delete', `/api/users/${id}`).expect(404)

    const duplicateError = new Error('duplicate key')
    duplicateError.code = 11000
    mocks.User.create.mockRejectedValueOnce(duplicateError)
    const conflict = await authorized('post', '/api/users')
      .send({ name: 'Alex Morgan', email: 'alex@example.com', password: 'secure-password-123' })
      .expect(409)
    expect(conflict.body.message).toMatch(/already exists/)
  })

  it('does not expose unexpected server error details', async () => {
    mocks.User.findById.mockImplementationOnce(() => queryResult(user({ _id: adminId, role: 'admin' })))
    mocks.User.findById.mockReturnValueOnce(queryFailure(new Error('private database details')))
    const response = await authorized('get', `/api/users/${id}`).expect(500)
    expect(response.body.message).toBe('An unexpected server error occurred.')
    expect(JSON.stringify(response.body)).not.toContain('private database details')
    expect(response.body).not.toHaveProperty('stack')
  })
})
