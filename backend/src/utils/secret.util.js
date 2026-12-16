import crypto from 'crypto'

// Reversible encryption for secrets we must send on to another service (the SMTP app password).
// Keyed from SETTINGS_ENCRYPTION_KEY, else JWT_SECRET: changing the key means re-entering the secret.
const key = () => crypto.createHash('sha256').update(process.env.SETTINGS_ENCRYPTION_KEY || process.env.JWT_SECRET).digest()

export const encryptSecret = (plain) => {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.')
}

export const decryptSecret = (stored) => {
  const [iv, tag, data] = stored.split('.').map((s) => Buffer.from(s, 'base64'))
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}
