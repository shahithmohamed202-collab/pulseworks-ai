import mongoose from 'mongoose'

export async function connectDatabase(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error('MONGODB_URI is required to start the API.')
  }

  try {
    await mongoose.connect(uri)
    console.info('MongoDB connected.')
  } catch {
    throw new Error('MongoDB connection failed. Check MONGODB_URI and database availability.')
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
  }
}
