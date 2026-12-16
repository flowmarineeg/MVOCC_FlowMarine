import { Router } from 'express'
import * as ctrl from './settings.controller.js'
import { emailSettingsRules, testEmailRules } from './settings.validation.js'
import { authenticate, authorize } from '../../Middleware/auth.middleware.js'

const router = Router()
router.use(authenticate, authorize('settings:email'))

router.get('/email', ctrl.getEmail)
router.put('/email', emailSettingsRules, ctrl.saveEmail)
router.delete('/email', ctrl.removeEmail)
router.post('/email/test', testEmailRules, ctrl.testEmail)

export default router
