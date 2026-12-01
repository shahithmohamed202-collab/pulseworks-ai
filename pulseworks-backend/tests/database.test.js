import mongoose from 'mongoose'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { connectDatabase } from '../src/config/database.js'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('MongoDB connection configuration', () => {
  it('requires an explicit MongoDB URI', async () => {
    const connect = vi.spyOn(mongoose, 'connect')
    await expect(connectDatabase('')).rejects.toThrow('MONGODB_URI is required')
    expect(connect).not.toHaveBeenCalled()
  })

  it('does not expose a failed URI or driver error in its startup message', async () => {
    const secretUri = 'mongodb://user:secret@database.example/pulseworks'
    vi.spyOn(mongoose, 'connect').mockRejectedValue(new Error(`Unable to connect to ${secretUri}`))
    await expect(connectDatabase(secretUri)).rejects.toThrow(
      'MongoDB connection failed. Check MONGODB_URI and database availability.',
    )
    await expect(connectDatabase(secretUri)).rejects.not.toThrow('secret')
  })
})
