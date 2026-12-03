import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { signAuthToken } from '../src/services/authService.js'

const mocks = vi.hoisted(() => ({
  Task: {
    findOne: vi.fn(),
  },
  User: {
    findById: vi.fn(),
  },
}))

vi.mock('../src/models/Task.js', () => ({ default: mocks.Task }))
vi.mock('../src/models/User.js', () => ({ default: mocks.User }))

import { createApp } from '../src/app.js'

const app = createApp()
const taskId = '64b000000000000000000101'
const memberId = '64b000000000000000000102'
const rateLimitedMemberId = '64b000000000000000000103'

function query(value) {
  const result = {
    select: vi.fn(() => result),
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject)
    },
  }
  return result
}

function authorizedSummary(userId = memberId) {
  return request(app)
    .post(`/api/tasks/${taskId}/summarize`)
    .set('Cookie', `pulseworks_session=${signAuthToken(userId)}`)
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.FRONTEND_ORIGINS = 'http://localhost:5173'
  process.env.JWT_SECRET = 'test-jwt-secret-with-at-least-thirty-two-characters'
  process.env.AI_API_URL = 'https://ai.example/v1/chat/completions'
  process.env.AI_API_KEY = 'test-secret-ai-key'
  process.env.AI_MODEL = 'test-model'
  mocks.User.findById.mockImplementation((id) => query({
    _id: id,
    name: 'Test Member',
    role: 'member',
  }))
  mocks.Task.findOne.mockReturnValue(query({
    title: 'Ship an update',
    description: 'Prepare and release the product update.',
    category: 'Product',
    priority: 'high',
    dueDate: new Date('2026-12-10T00:00:00.000Z'),
  }))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: '  Prepare and release the product update.  ' } }],
    }),
  }))
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AI task summarizer proxy', () => {
  it('summarizes an authorized task using the configured server-side provider', async () => {
    const response = await authorizedSummary().expect(200)

    expect(mocks.Task.findOne).toHaveBeenCalledWith({
      _id: taskId,
      createdBy: memberId,
    })
    expect(response.body).toEqual({
      success: true,
      data: { summary: 'Prepare and release the product update.' },
    })
    expect(JSON.stringify(response.body)).not.toContain(process.env.AI_API_KEY)

    const [url, options] = fetch.mock.calls[0]
    expect(url).toBe(process.env.AI_API_URL)
    expect(options.headers.Authorization).toBe(`Bearer ${process.env.AI_API_KEY}`)
    expect(JSON.parse(options.body)).toMatchObject({
      model: process.env.AI_MODEL,
      max_tokens: 180,
      messages: [
        { role: 'system', content: expect.stringContaining('untrusted data') },
        { role: 'user', content: expect.stringContaining('Prepare and release') },
      ],
    })
  })

  it('returns 400 for invalid task IDs and 404 for inaccessible or missing tasks', async () => {
    await request(app)
      .post('/api/tasks/not-an-object-id/summarize')
      .set('Cookie', `pulseworks_session=${signAuthToken(memberId)}`)
      .expect(400)
    expect(mocks.Task.findOne).not.toHaveBeenCalled()

    mocks.Task.findOne.mockReturnValueOnce(query(null))
    await authorizedSummary().expect(404)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('returns a safe provider error without exposing provider response details', async () => {
    fetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: 'test-secret-ai-key provider detail' }),
    })

    const response = await authorizedSummary().expect(502)
    expect(response.body.message).toBe('AI summarization is temporarily unavailable.')
    expect(JSON.stringify(response.body)).not.toContain(process.env.AI_API_KEY)
    expect(JSON.stringify(response.body)).not.toContain('provider detail')
  })

  it('returns a safe unavailable response if provider configuration is missing', async () => {
    delete process.env.AI_API_KEY

    const response = await authorizedSummary().expect(503)
    expect(response.body.message).toBe('AI summarization is not configured.')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('limits each authenticated user to ten requests per minute', async () => {
    const limitedRequest = () => authorizedSummary(rateLimitedMemberId)
    const results = []
    for (let index = 0; index < 11; index += 1) {
      results.push(await limitedRequest())
    }

    expect(results.slice(0, 10).every((response) => response.status === 200)).toBe(true)
    expect(results[10].status).toBe(429)
    expect(results[10].headers['retry-after']).toBeTruthy()
    expect(results[10].body.message).toMatch(/Too many summarization requests/)
    expect(fetch).toHaveBeenCalledTimes(10)
  })
})
