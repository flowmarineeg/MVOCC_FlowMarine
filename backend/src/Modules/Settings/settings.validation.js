import { body } from 'express-validator'

export const emailSettingsRules = [
  body('host').isString().trim().matches(/^[A-Za-z0-9.-]+$/).withMessage('SMTP host must be a server name, e.g. smtp.gmail.com'),
  body('port').isInt({ min: 1, max: 65535 }).withMessage('Port must be a number from 1 to 65535').toInt(),
  body('username').isString().trim().notEmpty().withMessage('Username (email address) is required'),
  body('password').optional().isString().isLength({ max: 500 }).withMessage('App password is too long'),
  body('fromName').optional().isString().trim().isLength({ max: 100 }).not().matches(/[<>"\r\n]/).withMessage('Sender name cannot contain < > " or line breaks'),
  body('fromEmail').optional({ values: 'falsy' }).isString().trim().isEmail().withMessage('Sender email is not a valid address'),
]

export const testEmailRules = [body('to').isString().trim().isEmail().withMessage('Enter a valid recipient address')]
