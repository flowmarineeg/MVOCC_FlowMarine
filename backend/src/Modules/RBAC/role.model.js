import mongoose from 'mongoose'

const roleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Role name is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    permissions: {
      type: [String],
      default: [],
    },
    isSystem: {
      type: Boolean,
      default: false,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { timestamps: true }
)

// Already-seeded databases never re-run the seed, so give the admin system role newer permissions here.
export const grantAdminPermission = (permission) =>
  mongoose.model('Role').updateOne({ name: 'admin', isSystem: true }, { $addToSet: { permissions: permission } })

export default mongoose.model('Role', roleSchema)
