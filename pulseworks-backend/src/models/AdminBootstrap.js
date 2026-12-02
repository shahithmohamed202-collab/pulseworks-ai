import mongoose from 'mongoose'

const adminBootstrapSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'initial-admin' },
    completedAt: { type: Date },
  },
  {
    versionKey: false,
    strict: 'throw',
  },
)

export default mongoose.models.AdminBootstrap ||
  mongoose.model('AdminBootstrap', adminBootstrapSchema)
