import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import request from 'supertest'

const ids = {
  task: '64b000000000000000000001',
  admin: '64b000000000000000000002',
  member: '64b000000000000000000003',
  createdUser: '64b000000000000000000004',
}

const mocks = {
  AdminBootstrap: {
    findOneAndUpdate: jest.fn(),
    deleteOne: jest.fn(),
  },
  Task: {
    create: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
    countDocuments: jest.fn(),
  },
  User: {
    create: jest.fn(),
    find: jest.fn(),
    findById: jest.fn(),
    findOne: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findByIdAndDelete: jest.fn(),
    exists: jest.fn(),
    countDocuments: jest.fn(),
  },
  WorkspaceActivity: {
    create: jest.fn(),
  },
}

jest.unstable_mockModule('../../src/models/AdminBootstrap.js', () => ({
  default: mocks.AdminBootstrap,
}))
jest.unstable_mockModule('../../src/models/Task.js', () => ({ default: mocks.Task }))
jest.unstable_mockModule('../../src/models/User.js', () => ({ default: mocks.User }))
jest.unstable_mockModule('../../src/models/WorkspaceActivity.js', () => ({
  default: mocks.WorkspaceActivity,
}))
jest.unstable_mockModule('../../src/models/WorkspaceMessage.js', () => ({
  default: { find: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
}))

const { createApp } = await import('../../src/app.js')
const { hashPassword, signAuthToken } = await import('../../src/services/authService.js')
const userRecords = new Map()
const app = createApp()

function query(value) {
  const result = {
    select: jest.fn(() => result),
    sort: jest.fn(() => result),
    skip: jest.fn(() => result),
    limit: jest.fn(() => result),
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject)
    },
  }
  return result
}

function task(overrides = {}) {
  return {
    _id: ids.task,
    title: 'Review API coverage',
    description: 'Exercise authenticated endpoints',
    category: 'Engineering',
    status: 'pending',
    priority: 'high',
    dueDate: null,
    assignedTo: null,
    createdBy: ids.member,
    attachments: [],
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  }
}

function authenticated(method, path, userId = ids.member) {
  return request(app)[method](path)
    .set('Cookie', `pulseworks_session=${signAuthToken(userId)}`)
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.FRONTEND_ORIGINS = 'http://localhost:5173'
  process.env.JWT_SECRET = 'jest-test-secret-with-at-least-thirty-two-characters'
  process.env.ADMIN_BOOTSTRAP_SECRET = 'jest-bootstrap-secret-with-at-least-32-chars'
  userRecords.clear()

  mocks.User.create.mockImplementation(async (values) => {
    const user = {
      _id: values.email === 'new.member@example.com'
        ? ids.createdUser
        : values.role === 'admin' ? ids.admin : ids.member,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      ...values,
    }
    userRecords.set(String(user._id), user)
    return user
  })
  mocks.User.findById.mockImplementation((userId) => query(userRecords.get(String(userId)) || null))
  mocks.User.findByIdAndUpdate.mockImplementation(async (userId, changes) => {
    const user = userRecords.get(String(userId))
    if (!user) return null
    const updatedUser = { ...user, ...changes }
    userRecords.set(String(userId), updatedUser)
    return updatedUser
  })
  mocks.User.findByIdAndDelete.mockImplementation(async (userId) => {
    const user = userRecords.get(String(userId))
    userRecords.delete(String(userId))
    return user || null
  })
  mocks.User.findOne.mockImplementation(({ email }) =>
    query([...userRecords.values()].find((user) => user.email === email) || null))
  mocks.User.find.mockImplementation(() => query([...userRecords.values()]))
  mocks.User.exists.mockResolvedValue(null)
  mocks.User.countDocuments.mockResolvedValue(1)
  mocks.AdminBootstrap.findOneAndUpdate.mockResolvedValue({ _id: 'initial-admin' })
  mocks.AdminBootstrap.deleteOne.mockResolvedValue({ deletedCount: 1 })
  userRecords.set(ids.member, {
    _id: ids.member,
    name: 'Member One',
    email: 'member@example.com',
    role: 'member',
  })
  userRecords.set(ids.admin, {
    _id: ids.admin,
    name: 'Admin One',
    email: 'admin@example.com',
    role: 'admin',
  })

  mocks.Task.create.mockImplementation(async (values) => task(values))
  mocks.Task.find.mockReturnValue(query([task()]))
  mocks.Task.findOne.mockReturnValue(query(task()))
  mocks.Task.findOneAndUpdate.mockImplementation(async (_filter, values) => task(values))
  mocks.Task.findOneAndDelete.mockResolvedValue(task())
  mocks.Task.countDocuments.mockResolvedValue(1)
  mocks.WorkspaceActivity.create.mockImplementation(async (values) => ({
    _id: ids.task,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    ...values,
  }))
})

describe('Jest authentication and CRUD route tests', () => {
  it('registers, returns the authenticated profile, and logs out', async () => {
    const registered = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Member One',
        email: 'MEMBER@example.com',
        password: 'a-secure-password',
      })
      .expect(201)

    expect(registered.body.data).toMatchObject({
      id: ids.member,
      name: 'Member One',
      email: 'member@example.com',
      role: 'member',
    })
    expect(registered.headers['set-cookie'][0]).toContain('HttpOnly')

    const profile = await request(app)
      .get('/api/auth/me')
      .set('Cookie', registered.headers['set-cookie'][0])
      .expect(200)
    expect(profile.body.data).toMatchObject({
      id: ids.member,
      email: 'member@example.com',
      role: 'member',
    })

    const logout = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', registered.headers['set-cookie'][0])
      .expect(200)
    expect(logout.headers['set-cookie'][0]).toContain('pulseworks_session=')
  })

  it('authenticates valid credentials and rejects an incorrect password', async () => {
    userRecords.set(ids.member, {
      _id: ids.member,
      name: 'Member One',
      email: 'member@example.com',
      role: 'member',
      passwordHash: await hashPassword('a-secure-password'),
    })

    const success = await request(app)
      .post('/api/auth/login')
      .send({ email: 'MEMBER@example.com', password: 'a-secure-password' })
      .expect(200)
    expect(success.body.data.id).toBe(ids.member)
    expect(success.headers['set-cookie'][0]).toContain('HttpOnly')

    const failure = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@example.com', password: 'incorrect-password' })
      .expect(401)
    expect(failure.body.message).toBe('Email or password is incorrect.')
  })

  it('creates and lists a member task within the authenticated owner scope', async () => {
    userRecords.set(ids.member, {
      _id: ids.member,
      name: 'Member One',
      email: 'member@example.com',
      role: 'member',
    })

    const created = await authenticated('post', '/api/tasks')
      .send({ title: 'Ship API coverage', category: 'Engineering', priority: 'high' })
      .expect(201)
    expect(mocks.Task.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Ship API coverage',
      createdBy: ids.member,
    }))
    expect(created.body.data).toMatchObject({
      id: ids.task,
      title: 'Ship API coverage',
      status: 'pending',
    })

    const listed = await authenticated('get', '/api/tasks?limit=10').expect(200)
    expect(mocks.Task.find).toHaveBeenCalledWith({ createdBy: ids.member })
    expect(listed.body.data[0]).toMatchObject({ id: ids.task, title: 'Review API coverage' })
  })

  it('updates and deletes a task through authenticated CRUD routes', async () => {
    const updated = await authenticated('put', `/api/tasks/${ids.task}`)
      .send({ status: 'completed' })
      .expect(200)
    expect(mocks.Task.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: ids.task, createdBy: ids.member },
      { status: 'completed' },
      expect.any(Object),
    )
    expect(updated.body.data.status).toBe('completed')

    const deleted = await authenticated('delete', `/api/tasks/${ids.task}`).expect(200)
    expect(mocks.Task.findOneAndDelete).toHaveBeenCalledWith({
      _id: ids.task,
      createdBy: ids.member,
    })
    expect(deleted.body).toEqual({ success: true, data: { id: ids.task } })
  })

  it('requires authentication and preserves member/admin route authorization', async () => {
    await request(app).get('/api/tasks').expect(401)

    userRecords.set(ids.member, {
      _id: ids.member,
      name: 'Member One',
      email: 'member@example.com',
      role: 'member',
    })
    await authenticated('get', '/api/users').expect(403)

    userRecords.set(ids.admin, {
      _id: ids.admin,
      name: 'Admin One',
      email: 'admin@example.com',
      role: 'admin',
    })
    const allTasks = await authenticated('get', '/api/tasks', ids.admin).expect(200)
    expect(mocks.Task.find).toHaveBeenCalledWith({})
    expect(allTasks.body.success).toBe(true)
  })

  it('creates, reads, updates, and deletes users through admin CRUD routes', async () => {
    const created = await authenticated('post', '/api/users', ids.admin)
      .send({
        name: 'New Member',
        email: 'new.member@example.com',
        password: 'a-secure-password',
      })
      .expect(201)
    expect(created.body.data).toMatchObject({
      id: ids.createdUser,
      name: 'New Member',
      email: 'new.member@example.com',
      role: 'member',
    })
    expect(created.body.data).not.toHaveProperty('passwordHash')

    const found = await authenticated('get', `/api/users/${ids.createdUser}`, ids.admin)
      .expect(200)
    expect(found.body.data.id).toBe(ids.createdUser)

    const updated = await authenticated('put', `/api/users/${ids.createdUser}`, ids.admin)
      .send({ name: 'Updated Member' })
      .expect(200)
    expect(updated.body.data.name).toBe('Updated Member')

    const listed = await authenticated('get', '/api/users?limit=10', ids.admin).expect(200)
    expect(listed.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: ids.createdUser, name: 'Updated Member' }),
    ]))

    const deleted = await authenticated('delete', `/api/users/${ids.createdUser}`, ids.admin)
      .expect(200)
    expect(deleted.body).toEqual({ success: true, data: { id: ids.createdUser } })
  })
})
