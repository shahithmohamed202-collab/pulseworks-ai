import mongoose from 'mongoose'

const workspaceMessageSchema = new mongoose.Schema(
  {
    workspaceUserId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    senderId: { type: mongoose.Schema.Types.ObjectId, required: true },
    senderName: { type: String, required: true, trim: true, maxlength: 80 },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

workspaceMessageSchema.index({ workspaceUserId: 1, createdAt: -1 })

export default mongoose.models.WorkspaceMessage ||
  mongoose.model('WorkspaceMessage', workspaceMessageSchema)
