import { validationResult } from 'express-validator'
import * as service from './settings.service.js'
import { logAction, getRequestMeta } from '../AuditLog/auditLog.service.js'

const invalid = (req, res) => {
  const errors = validationResult(req)
  if (errors.isEmpty()) return false
  // only the messages: express-validator's `value` would echo the submitted password back
  res.status(400).json({ success: false, errors: errors.array().map(({ msg, path }) => ({ msg, path })) })
  return true
}

const audit = (req, action, description) =>
  logAction({ user: req.user, action, resource: 'Settings', description, ...getRequestMeta(req) })

export const getEmail = async (req, res, next) => {
  try {
    res.json({ success: true, data: await service.getEmailSettings() })
  } catch (err) { next(err) }
}

export const saveEmail = async (req, res, next) => {
  try {
    if (invalid(req, res)) return
    const data = await service.saveEmailSettings(req.body, req.user.id)
    await audit(req, 'UPDATE', `SMTP settings saved (${data.host}, ${data.username})`)
    res.json({ success: true, data })
  } catch (err) { next(err) }
}

export const removeEmail = async (req, res, next) => {
  try {
    const data = await service.deleteEmailSettings()
    await audit(req, 'DELETE', 'SMTP settings removed')
    res.json({ success: true, data })
  } catch (err) { next(err) }
}

export const testEmail = async (req, res, next) => {
  try {
    if (invalid(req, res)) return
    await service.testEmail(req.body.to)
    await audit(req, 'TEST_EMAIL', `Test email sent to ${req.body.to}`)
    res.json({ success: true })
  } catch (err) { next(err) }
}
