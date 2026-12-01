import { describe, expect, it } from 'vitest'
import Task from '../src/models/Task.js'

function attachment(url, index = 0) {
  return {
    url,
    publicId: `task-attachments/${index}`,
    originalName: `${index}.jpg`,
    format: 'jpg',
    bytes: 100,
  }
}

describe('Task attachment schema', () => {
  it('accepts HTTPS attachment URLs and rejects other schemes', async () => {
    const validTask = new Task({
      title: 'Validate attachment URLs',
      attachments: [attachment('https://res.cloudinary.com/example/image.jpg')],
    })
    await expect(validTask.validate()).resolves.toBeUndefined()

    for (const url of [
      'http://res.cloudinary.com/example/image.jpg',
      'javascript:alert(1)',
    ]) {
      const invalidTask = new Task({
        title: 'Reject unsafe attachment URLs',
        attachments: [attachment(url)],
      })
      await expect(invalidTask.validate()).rejects.toThrow(/HTTPS/)
    }
  })

  it('rejects documents with more than five attachments', async () => {
    const task = new Task({
      title: 'Enforce attachment count',
      attachments: Array.from({ length: 6 }, (_, index) =>
        attachment(`https://res.cloudinary.com/example/${index}.jpg`, index),
      ),
    })

    await expect(task.validate()).rejects.toThrow(/at most 5/)
  })
})
