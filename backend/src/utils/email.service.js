import nodemailer from 'nodemailer'
import EmailSettings from '../Modules/Settings/emailSettings.model.js'
import { decryptSecret } from './secret.util.js'

let loggedFallbackWarning = false

// The account saved on the Settings page wins; SMTP_* in .env is the fallback.
const getConfig = async () => {
  const saved = await EmailSettings.findOne({ key: 'email' }).select('+passwordEncrypted').lean()
  if (saved) {
    const address = saved.fromEmail || saved.username
    return {
      host: saved.host,
      port: saved.port,
      auth: { user: saved.username, pass: decryptSecret(saved.passwordEncrypted) },
      from: saved.fromName ? { name: saved.fromName, address } : address,
    }
  }
  if (!process.env.SMTP_HOST) return null
  return {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    from: process.env.SMTP_FROM,
  }
}

// Returns false when no server is configured and the message was only logged.
const send = async ({ to, subject, html }) => {
  const config = await getConfig()
  if (!config) {
    if (!loggedFallbackWarning) {
      console.warn('📧 SMTP not configured — emails will be logged to console instead of sent')
      loggedFallbackWarning = true
    }
    console.log(`\n📧 [DEV EMAIL] To: ${to}\nSubject: ${subject}\n${html}\n`)
    return false
  }
  const { from, host, port, auth } = config
  const transporter = nodemailer.createTransport({
    host, port, auth, secure: port === 465, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
  })
  await transporter.sendMail({ from, to, subject, html })
  return true
}

export const sendTestEmail = async ({ to }) =>
  send({ to, subject: 'NVOCC test email', html: '<p>Your email settings work. This message was sent from the NVOCC Ops Console.</p>' })

export const sendPasswordResetEmail = async ({ to, name, resetLink }) => {
  await send({
    to,
    subject: 'Reset your NVOCC password',
    html: `
      <p>Hi ${name || ''},</p>
      <p>We received a request to reset your NVOCC password. This link expires soon and can only be used once.</p>
      <p><a href="${resetLink}">Reset your password</a></p>
      <p>If you didn't request this, you can ignore this email.</p>
    `,
  })
}

// Sprint 007 — Step 5 pre-alert to the POD agent (logs to the console when SMTP is not configured)
export const sendPreAlertEmail = async ({ to, subject, html }) => {
  await send({ to, subject, html })
}

export const sendInvitationEmail =async ({ to, inviteeName, roleName, invitedByName, inviteLink }) => {
  await send({
    to,
    subject: 'You’ve been invited to NVOCC Ops',
    html: `
      <p>Hi ${inviteeName || ''},</p>
      <p>${invitedByName || 'An admin'} invited you to join NVOCC Ops as <strong>${roleName}</strong>.</p>
      <p><a href="${inviteLink}">Accept the invitation</a> to set your password and get started.</p>
      <p>This invitation expires in a few days.</p>
    `,
  })
}
