import api from './api.js'

export const updateProfile = (data) => api.put('/auth/profile', data).then((r) => r.data.data)
export const getEmailSettings = () => api.get('/settings/email').then((r) => r.data.data)
export const saveEmailSettings = (data) => api.put('/settings/email', data).then((r) => r.data.data)
export const deleteEmailSettings = () => api.delete('/settings/email').then((r) => r.data.data)
export const sendTestEmail = (to) => api.post('/settings/email/test', { to }).then((r) => r.data)
