import mongoose from 'mongoose'

// A single document (key: 'email') holding the SMTP account the app sends from.
const emailSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'email', unique: true },
    host: { type: String, required: true, trim: true },
    port: { type: Number, required: true },
    username: { type: String, required: true, trim: true },
    passwordEncrypted: { type: String, required: true, select: false },
    fromName: { type: String, default: '', trim: true },
    fromEmail: { type: String, default: '', trim: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
)

export default mongoose.model('EmailSettings', emailSettingsSchema)
