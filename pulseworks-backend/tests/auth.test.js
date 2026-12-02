import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'

const mocks = vi.hoisted(() => ({
  User: {
    create: vi.fn(),
    findById: vi.fn(),
    findOne: vi.fn(),
    exists: vi.fn(),
    countDocuments: vi.fn(),
  },
  AdminBootstrap: {
    findOneAndUpdate: vi.fn(),
    deleteOne: vi.fn(),
  },
}))

vi.mock('../src/models/User.js', () => ({ default: mocks.User }))
vi.mock('../src/models/AdminBootstrap.js', () => ({ default: mocks.AdminBootstrap }))

import { createApp } from '../src/app.js'
import { hashPassword, verifyPassword } from '../src/services/authService.js'

const app = createApp()
const userId = '64b000000000000000000099'
let savedUser

function query(value) {
  const result = {
    select: vi.fn(() => result),
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject)
    },
  }
  return result
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.FRONTEND_ORIGINS = 'http://localhost:5173,http://localhost:5174'
  process.env.JWT_SECRET = 'test-jwt-secret-with-at-least-thirty-two-characters'
  process.env.ADMIN_BOOTSTRAP_SECRET = 'test-admin-bootstrap-secret-with-at-least-32-chars'
  savedUser = null
  mocks.User.create.mockImplementation(async (values) => {
    savedUser = {
      _id: userId,
      createdAt: new Date('2026-12-02T00:00:00.000Z'),
      ...values,
    }
    return savedUser
  })
  mocks.User.findById.mockImplementation(() => query(savedUser))
  mocks.User.findOne.mockImplementation(() => query(savedUser))
  mocks.User.exists.mockResolvedValue(null)
  mocks.User.countDocuments.mockResolvedValue(0)
  mocks.AdminBootstrap.findOneAndUpdate.mockResolvedValue({ _id: 'initial-admin' })
  mocks.AdminBootstrap.deleteOne.mockResolvedValue({ deletedCount: 1 })
})

describe('registration and session cookies', () => {
  it('registers members and issues an HttpOnly JWT cookie', async () => {
    const rawPassword = '  a-secure-password  '
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Member One',
        email: 'MEMBER@example.com',
        password: rawPassword,
      })
      .expect(201)

    expect(mocks.User.create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Member One',
      email: 'member@example.com',
      role: 'member',
      passwordHash: expect.stringMatching(/^scrypt\$16384\$/),
    }))
    expect(response.body.data).toMatchObject({
      id: userId,
      email: 'member@example.com',
      role: 'member',
    })
    expect(response.body.data).not.toHaveProperty('passwordHash')
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly')
    expect(response.headers['set-cookie'][0]).toContain('SameSite=Lax')
    expect(response.headers['set-cookie'][0]).not.toContain('a-secure-password')

    const current = await request(app)
      .get('/api/auth/me')
      .set('Cookie', response.headers['set-cookie'][0])
      .expect(200)
    expect(current.body.data.role).toBe('member')
    expect(await verifyPassword(rawPassword, savedUser.passwordHash)).toBe(true)
  })

  it('does not allow public registration to assign an administrator role', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Attempted Admin',
        email: 'admin@example.com',
        password: 'a-secure-password',
        role: 'admin',
      })
      .expect(400)
    expect(mocks.User.create).not.toHaveBeenCalled()
  })

  it('logs in with a valid password and returns a generic invalid-credentials error', async () => {
    const passwordHash = await hashPassword('a-secure-password')
    savedUser = {
      _id: userId,
      name: 'Member One',
      email: 'member@example.com',
      role: 'member',
      passwordHash,
    }

    const success = await request(app)
      .post('/api/auth/login')
      .send({ email: 'MEMBER@example.com', password: 'a-secure-password' })
      .expect(200)
    expect(success.headers['set-cookie'][0]).toContain('HttpOnly')

    const failure = await request(app)
      .post('/api/auth/login')
      .send({ email: 'member@example.com', password: 'incorrect-password' })
      .expect(401)
    expect(failure.body.message).toBe('Email or password is incorrect.')
  })

  it('requires authentication and denies member access to admin user routes', async () => {
    await request(app).get('/api/users').expect(401)
    await request(app).get('/api/tasks').expect(401)

    const registered = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Member One',
        email: 'member@example.com',
        password: 'a-secure-password',
      })
      .expect(201)

    await request(app)
      .get('/api/users')
      .set('Cookie', registered.headers['set-cookie'][0])
      .expect(403)

    const logout = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', registered.headers['set-cookie'][0])
      .expect(200)
    expect(logout.headers['set-cookie'][0]).toContain('pulseworks_session=')
  })
})

describe('initial administrator bootstrap', () => {
  it('creates an administrator only with the configured bootstrap secret', async () => {
    const response = await request(app)
      .post('/api/auth/bootstrap-admin')
      .send({
        name: 'Workspace Admin',
        email: 'admin@example.com',
        password: 'a-secure-password',
        bootstrapSecret: process.env.ADMIN_BOOTSTRAP_SECRET,
      })
      .expect(201)

    expect(mocks.User.create).toHaveBeenCalledWith(expect.objectContaining({
      role: 'admin',
      email: 'admin@example.com',
      passwordHash: expect.stringMatching(/^scrypt\$16384\$/),
    }))
    expect(response.body.data.role).toBe('admin')
    expect(mocks.AdminBootstrap.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'initial-admin', completedAt: { $exists: false } },
      expect.objectContaining({ $set: { completedAt: expect.any(Date) } }),
      expect.objectContaining({ upsert: true }),
    )
  })

  it('rejects invalid bootstrap secrets without creating an account', async () => {
    await request(app)
      .post('/api/auth/bootstrap-admin')
      .send({
        name: 'Workspace Admin',
        email: 'admin@example.com',
        password: 'a-secure-password',
        bootstrapSecret: 'wrong-secret',
      })
      .expect(401)
    expect(mocks.User.create).not.toHaveBeenCalled()
  })
})
