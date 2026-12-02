import mongoose from 'mongoose'

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      unique: true,
    },
    passwordHash: { type: String, select: false },
    role: { type: String, enum: ['member', 'user', 'admin'], default: 'member' },
  },
  {
    timestamps: true,
    strict: 'throw',
    toJSON: {
      transform(_document, result) {
        result.id = result._id.toString()
        delete result._id
        delete result.__v
        return result
      },
    },
  },
)

userSchema.index({ createdAt: -1 })

export default mongoose.models.User || mongoose.model('User', userSchema)
