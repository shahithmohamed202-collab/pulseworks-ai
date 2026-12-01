import mongoose from 'mongoose'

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
