import EmailSettings from './emailSettings.model.js'
import { encryptSecret } from '../../utils/secret.util.js'
import { sendTestEmail } from '../../utils/email.service.js'

const badRequest = (message) => Object.assign(new Error(message), { statusCode: 400 })

// Never returns the password, only whether one is stored.
export const getEmailSettings = async () => {
  const doc = await EmailSettings.findOne({ key: 'email' }).lean()
  if (doc) {
    const { host, port, username, fromName, fromEmail, updatedAt } = doc
    return { source: 'database', host, port, username, fromName, fromEmail, hasPassword: true, updatedAt }
  }
  return { source: process.env.SMTP_HOST ? 'env' : 'none', hasPassword: false }
}

export const saveEmailSettings = async ({ host, port, username, password, fromName = '', fromEmail = '' }, userId) => {
  const existing = await EmailSettings.findOne({ key: 'email' }).select('+passwordEncrypted')
  // A stored password is only ever sent to the server and account it was entered for.
  const sameAccount = existing && existing.host === host && existing.username === username
  if (!password && !sameAccount) throw badRequest('Enter the app password for this server and username')

  const doc = existing || new EmailSettings({ key: 'email' })
  // Google shows app passwords in groups of four with spaces that are not part of the password.
  const clean = password && host.endsWith('gmail.com') ? password.replace(/\s+/g, '') : password
  doc.set({ host, port, username, fromName, fromEmail, updatedBy: userId })
  if (clean) doc.passwordEncrypted = encryptSecret(clean)
  await doc.save()
  return getEmailSettings()
}

export const deleteEmailSettings = async () => {
  await EmailSettings.deleteOne({ key: 'email' })
  return getEmailSettings()
}

export const testEmail = async (to) => {
  try {
    const sent = await sendTestEmail({ to })
    if (!sent) throw badRequest('No email server is set up yet. Save the settings first.')
  } catch (err) {
    if (err.statusCode) throw err
    throw badRequest(`Sending failed: ${err.message}`)
  }
}
