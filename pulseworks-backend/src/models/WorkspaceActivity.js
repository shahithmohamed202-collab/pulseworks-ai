import mongoose from 'mongoose'

const workspaceActivitySchema = new mongoose.Schema(
  {
    workspaceUserId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    actorId: { type: mongoose.Schema.Types.ObjectId, required: true },
    actorName: { type: String, required: true, trim: true, maxlength: 80 },
    action: { type: String, enum: ['created', 'updated', 'deleted'], required: true },
    taskId: { type: String, required: true, maxlength: 24 },
    taskTitle: { type: String, required: true, trim: true, maxlength: 80 },
    summary: { type: String, required: true, trim: true, maxlength: 180 },
    read: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

workspaceActivitySchema.index({ workspaceUserId: 1, createdAt: -1 })

export default mongoose.models.WorkspaceActivity ||
  mongoose.model('WorkspaceActivity', workspaceActivitySchema)
