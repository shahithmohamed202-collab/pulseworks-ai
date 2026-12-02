import mongoose from 'mongoose'

const attachmentSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: true,
      validate: {
        validator: (value) => {
          try {
            return new URL(value).protocol === 'https:'
          } catch {
            return false
          }
        },
        message: 'Attachment URLs must use HTTPS.',
      },
    },
    publicId: { type: String, required: true, trim: true, maxlength: 255 },
    originalName: { type: String, required: true, trim: true, maxlength: 160 },
    format: { type: String, enum: ['jpg', 'png', 'webp'], required: true },
    bytes: { type: Number, required: true, min: 1, max: 5 * 1024 * 1024 },
    uploadedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: false },
)

const taskSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, default: '', maxlength: 500 },
    category: {
      type: String,
      enum: ['Product', 'Design', 'Engineering', 'Marketing', 'Operations'],
      default: 'Product',
    },
    status: {
      type: String,
      enum: ['pending', 'in-progress', 'completed'],
      default: 'pending',
      index: true,
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
    },
    dueDate: { type: Date, default: undefined },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: undefined,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: undefined,
      index: true,
    },
    attachments: {
      type: [attachmentSchema],
      default: [],
      validate: {
        validator: (attachments) => attachments.length <= 5,
        message: 'A task can have at most 5 attachments.',
      },
    },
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

taskSchema.index({ createdAt: -1 })
taskSchema.index({ dueDate: 1 })

export default mongoose.models.Task || mongoose.model('Task', taskSchema)
