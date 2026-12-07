import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import request from 'supertest'

const mocks = vi.hoisted(() => ({
  cloudinary: {
    config: vi.fn(),
    uploader: {
      upload_stream: vi.fn(),
      destroy: vi.fn(),
    },
  },
  Task: {
    findById: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    findByIdAndDelete: vi.fn(),
    exists: vi.fn(),
  },
  WorkspaceActivity: {
    create: vi.fn(),
  },
  User: {
    findById: vi.fn(),
  },
}))

vi.mock('cloudinary', () => ({ v2: mocks.cloudinary }))
vi.mock('../src/models/Task.js', () => ({ default: mocks.Task }))
vi.mock('../src/models/WorkspaceActivity.js', () => ({ default: mocks.WorkspaceActivity }))
vi.mock('../src/models/User.js', () => ({ default: mocks.User }))

import { createApp } from '../src/app.js'
import { signAuthToken } from '../src/services/authService.js'

const app = createApp()
const taskId = '64b000000000000000000001'
const storedAttachmentId = '64b000000000000000000010'

const images = {
  jpg: {
    name: 'team-photo.jpg',
    mime: 'image/jpeg',
    buffer: Buffer.from(
      '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAH/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/AKf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/AF//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAEDAQE/AF//2Q==',
      'base64',
    ),
    format: 'jpg',
  },
  png: {
    name: 'preview.png',
    mime: 'image/png',
    buffer: readFileSync(new URL('../../src/assets/hero.png', import.meta.url)),
    format: 'png',
  },
  webp: {
    name: 'mock.webp',
    mime: 'image/webp',
    buffer: Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64'),
    format: 'webp',
  },
}

let storedTask
let attachmentSequence

function taskQuery(value) {
  const query = {
    select: vi.fn(() => query),
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject)
    },
  }
  return query
}

function taskRecord(overrides = {}) {
  return {
    _id: taskId,
    title: 'Attachment test task',
    description: 'Exercise image upload',
    category: 'Engineering',
    status: 'pending',
    priority: 'medium',
    dueDate: null,
    assignedTo: null,
    attachments: [],
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  }
}

function existingAttachment(overrides = {}) {
  return {
    _id: storedAttachmentId,
    url: 'https://res.cloudinary.com/test/image/upload/example.jpg',
    publicId: 'pulseworks-ai/task-attachments/example',
    originalName: 'existing.jpg',
    format: 'jpg',
    bytes: 8,
    uploadedAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  }
}

function attachImage(testRequest, image, { name = image.name, mime = image.mime, buffer = image.buffer } = {}) {
  return testRequest.attach('attachments', buffer, { filename: name, contentType: mime })
}

function startUpload() {
  return authorizedRequest('post', `/api/tasks/${taskId}/attachments`)
}

function authorizedRequest(method, path) {
  const token = signAuthToken(taskId)
  return request(app)[method](path).set('Cookie', `pulseworks_session=${token}`)
}

beforeEach(() => {
  vi.clearAllMocks()
  process.env.FRONTEND_ORIGINS = 'http://localhost:5173,http://localhost:5174'
  process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud'
  process.env.CLOUDINARY_API_KEY = 'test-key'
  process.env.CLOUDINARY_API_SECRET = 'test-secret'
  process.env.JWT_SECRET = 'test-jwt-secret-with-at-least-thirty-two-characters'
  attachmentSequence = 0
  storedTask = taskRecord()
  mocks.WorkspaceActivity.create.mockImplementation(async (values) => ({
    _id: '64b000000000000000000099',
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    ...values,
  }))
  mocks.User.findById.mockReturnValue(taskQuery({
    _id: taskId,
    name: 'Test Admin',
    email: 'admin@example.com',
    role: 'admin',
  }))

  mocks.Task.findById.mockImplementation(() => taskQuery(storedTask ? { ...storedTask } : null))
  mocks.Task.exists.mockImplementation(async () => Boolean(storedTask))
  mocks.Task.findOne.mockImplementation((filter) => {
    if (!storedTask) return taskQuery(null)
    if (filter['attachments._id']) {
      const match = storedTask.attachments.find(
        (attachment) => String(attachment._id) === String(filter['attachments._id']),
      )
      return taskQuery(match ? { ...storedTask, attachments: [match] } : null)
    }
    return taskQuery({ ...storedTask })
  })
  mocks.Task.findOneAndUpdate.mockImplementation(async (_filter, update) => {
    if (!storedTask) return null

    if (update.$push?.attachments?.$each) {
      const newAttachments = update.$push.attachments.$each
      if (storedTask.attachments.length + newAttachments.length > 5) return null
      storedTask.attachments.push(...newAttachments.map((attachment) => ({
        ...attachment,
        _id: String(++attachmentSequence).padStart(24, '0'),
      })))
    } else if (update.$pull?.attachments) {
      storedTask.attachments = storedTask.attachments.filter(
        (attachment) => String(attachment._id) !== String(update.$pull.attachments._id),
      )
    }

    return { ...storedTask, attachments: [...storedTask.attachments] }
  })
  mocks.Task.findByIdAndDelete.mockImplementation(async () => {
    const removed = storedTask
    storedTask = null
    return removed
  })
  mocks.cloudinary.uploader.upload_stream.mockImplementation((options, callback) => ({
    end(buffer) {
      const format = buffer.toString('ascii', 8, 12) === 'WEBP'
        ? 'webp'
        : buffer[0] === 0xff
          ? 'jpg'
          : 'png'
      setImmediate(() => callback(null, {
        secure_url: `https://res.cloudinary.com/test/image/upload/${options.public_id}.${format}`,
        public_id: `${options.folder}/${options.public_id}`,
        format,
        bytes: buffer.length,
      }))
    },
  }))
  mocks.cloudinary.uploader.destroy.mockResolvedValue({ result: 'ok' })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('task attachment upload validation', () => {
  it.each(Object.values(images))('accepts a complete $format image upload', async (image) => {
    const response = await attachImage(startUpload(), image).expect(201)
    expect(response.body.success).toBe(true)
    expect(response.body.data.attachments).toHaveLength(1)
    expect(response.body.data.attachments[0]).toMatchObject({
      url: expect.stringMatching(/^https:\/\//),
      publicId: expect.stringContaining('pulseworks-ai/task-attachments/'),
      originalName: image.name,
      format: image.format,
      bytes: image.buffer.length,
    })
    expect(mocks.cloudinary.uploader.upload_stream).toHaveBeenCalledWith(
      expect.objectContaining({
        folder: 'pulseworks-ai/task-attachments',
        resource_type: 'image',
        allowed_formats: ['jpg', 'png', 'webp'],
      }),
      expect.any(Function),
    )
  })

  it('rejects unsupported extensions and spoofed MIME types', async () => {
    await attachImage(startUpload(), images.jpg, {
      name: 'payload.exe',
      mime: 'image/jpeg',
    }).expect(400)
    await attachImage(startUpload(), images.jpg, {
      name: 'photo.jpg',
      mime: 'image/png',
    }).expect(400)
    expect(mocks.cloudinary.uploader.upload_stream).not.toHaveBeenCalled()
  })

  it('rejects a supported extension and MIME type with a mismatched signature', async () => {
    await attachImage(startUpload(), images.jpg, {
      name: 'spoofed.png',
      mime: 'image/png',
    }).expect(400)
    expect(mocks.cloudinary.uploader.upload_stream).not.toHaveBeenCalled()
  })

  it('rejects invalid file contents even when the extension and MIME type are supported', async () => {
    const invalidImages = [
      { image: images.jpg, buffer: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) },
      {
        image: images.png,
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      },
      { image: images.webp, buffer: Buffer.from('RIFF0000WEBPVP8 ', 'ascii') },
    ]

    for (const { image, buffer } of invalidImages) {
      await attachImage(startUpload(), image, { buffer }).expect(400)
    }
    expect(mocks.cloudinary.uploader.upload_stream).not.toHaveBeenCalled()
  })

  it('returns 413 for a file larger than 5 MB', async () => {
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1)
    oversized.set(images.jpg.buffer.subarray(0, 3))
    const response = await attachImage(startUpload(), images.jpg, { buffer: oversized }).expect(413)
    expect(response.body.message).toMatch(/5 MB/)
    expect(mocks.cloudinary.uploader.upload_stream).not.toHaveBeenCalled()
  })

  it('rejects more than five files and unexpected multipart fields', async () => {
    let upload = startUpload()
    for (let index = 0; index < 6; index += 1) upload = attachImage(upload, images.jpg)
    const tooMany = await upload.expect(400)
    expect(tooMany.body.message).toMatch(/at most 5/)
    expect(mocks.cloudinary.uploader.upload_stream).not.toHaveBeenCalled()

    await startUpload().field('taskTitle', 'not allowed').expect(400)
  })

  it('rejects more than five total attachments before Cloudinary upload', async () => {
    storedTask.attachments = Array.from({ length: 5 }, (_, index) =>
      existingAttachment({ _id: String(index + 1).padStart(24, '0') }),
    )
    await attachImage(startUpload(), images.jpg).expect(400)
    expect(mocks.cloudinary.uploader.upload_stream).not.toHaveBeenCalled()
  })

  it('rejects invalid and nonexistent task IDs before upload', async () => {
    await authorizedRequest('post', '/api/tasks/not-an-id/attachments').expect(400)
    storedTask = null
    await attachImage(startUpload(), images.png).expect(404)
    expect(mocks.cloudinary.uploader.upload_stream).not.toHaveBeenCalled()
  })
})

describe('Cloudinary persistence and cleanup', () => {
  it('uses configured Cloudinary credentials only on the backend', async () => {
    vi.resetModules()
    const { getCloudinary } = await import('../src/config/cloudinary.js')
    expect(getCloudinary()).toBe(mocks.cloudinary)
    expect(getCloudinary()).toBe(mocks.cloudinary)
    expect(mocks.cloudinary.config).toHaveBeenCalledWith({
      cloud_name: 'test-cloud',
      api_key: 'test-key',
      api_secret: 'test-secret',
      secure: true,
    })
    expect(mocks.cloudinary.config).toHaveBeenCalledTimes(1)
  })

  it('returns a safe client error when Cloudinary rejects undecodable image content', async () => {
    mocks.cloudinary.uploader.upload_stream.mockImplementationOnce((_options, callback) => ({
      end() {
        setImmediate(() => callback({ http_code: 400, message: 'Invalid image file: private provider details' }))
      },
    }))
    const response = await attachImage(startUpload(), images.jpg).expect(400)
    expect(response.body.message).toBe('The uploaded file could not be decoded as a valid image.')
    expect(JSON.stringify(response.body)).not.toContain('private provider details')
    expect(storedTask.attachments).toHaveLength(0)
  })

  it('treats unrelated Cloudinary HTTP errors as provider failures', async () => {
    mocks.cloudinary.uploader.upload_stream.mockImplementationOnce((_options, callback) => ({
      end() {
        setImmediate(() => callback({ http_code: 400, message: 'Invalid upload configuration' }))
      },
    }))
    const response = await attachImage(startUpload(), images.jpg).expect(502)
    expect(response.body.message).toBe('Cloudinary could not upload the attachment.')
    expect(JSON.stringify(response.body)).not.toContain('upload configuration')
  })

  it('deletes uploaded assets if MongoDB attachment persistence fails', async () => {
    mocks.Task.findOneAndUpdate.mockRejectedValueOnce(new Error('database write failed'))
    const response = await attachImage(startUpload(), images.jpg).expect(500)
    expect(response.body.success).toBe(false)
    expect(mocks.cloudinary.uploader.destroy).toHaveBeenCalledWith(
      expect.stringContaining('pulseworks-ai/task-attachments/'),
      expect.objectContaining({ resource_type: 'image' }),
    )
    expect(storedTask.attachments).toHaveLength(0)
  })

  it('logs failed rollback asset IDs without logging provider error details', async () => {
    const logger = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.cloudinary.uploader.destroy.mockRejectedValueOnce(new Error('private provider secret'))

    const { deleteUploadedAttachments } = await import('../src/services/taskAttachmentService.js')
    const cleaned = await deleteUploadedAttachments([{
      publicId: 'pulseworks-ai/task-attachments/cleanup-test',
    }])

    expect(cleaned).toBe(false)
    expect(logger).toHaveBeenCalledWith(
      '[cloudinary cleanup] attachment asset deletion failed',
      expect.objectContaining({
        context: 'upload_rollback',
        assets: [{
          publicId: 'pulseworks-ai/task-attachments/cleanup-test',
          code: 'CLOUDINARY_ERROR',
        }],
      }),
    )
    expect(JSON.stringify(logger.mock.calls)).not.toContain('private provider secret')
  })

  it('returns a service error without storing metadata when Cloudinary fails', async () => {
    mocks.cloudinary.uploader.upload_stream.mockImplementationOnce((_options, callback) => ({
      end() {
        setImmediate(() => callback(new Error('provider credentials must not be returned')))
      },
    }))
    const response = await attachImage(startUpload(), images.png).expect(502)
    expect(response.body.message).toBe('Cloudinary could not upload the attachment.')
    expect(JSON.stringify(response.body)).not.toContain('provider credentials')
    expect(storedTask.attachments).toHaveLength(0)
  })
})

describe('task attachment deletion', () => {
  beforeEach(() => {
    storedTask.attachments = [existingAttachment()]
  })

  it('deletes the matching Cloudinary asset and task metadata', async () => {
    const response = await authorizedRequest('delete', `/api/tasks/${taskId}/attachments/${storedAttachmentId}`)
      .expect(200)
    expect(mocks.cloudinary.uploader.destroy).toHaveBeenCalledWith(
      'pulseworks-ai/task-attachments/example',
      expect.objectContaining({ resource_type: 'image' }),
    )
    expect(response.body.data.attachments).toEqual([])
    expect(storedTask.attachments).toHaveLength(0)
  })

  it('returns 404 for an attachment not belonging to the task', async () => {
    const response = await authorizedRequest('delete', `/api/tasks/${taskId}/attachments/64b000000000000000000099`)
      .expect(404)
    expect(response.body.message).toBe('Attachment not found.')
    expect(mocks.cloudinary.uploader.destroy).not.toHaveBeenCalled()
  })

  it('retains task metadata when Cloudinary deletion fails', async () => {
    const logger = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.cloudinary.uploader.destroy.mockRejectedValueOnce(new Error('provider secret'))
    const response = await authorizedRequest('delete', `/api/tasks/${taskId}/attachments/${storedAttachmentId}`)
      .expect(502)
    expect(response.body.message).toBe('Cloudinary could not delete the attachment.')
    expect(storedTask.attachments).toHaveLength(1)
    expect(logger).toHaveBeenCalledWith(
      '[cloudinary cleanup] attachment asset deletion failed',
      expect.objectContaining({
        context: 'attachment_delete',
        assets: [{
          publicId: 'pulseworks-ai/task-attachments/example',
          code: 'CLEANUP_FAILED',
        }],
      }),
    )
    expect(JSON.stringify(logger.mock.calls)).not.toContain('provider secret')
  })
})
