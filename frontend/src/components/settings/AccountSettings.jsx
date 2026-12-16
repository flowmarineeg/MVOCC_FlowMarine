'use client'

import { useState } from 'react'
import * as authApi from '@/services/auth'
import * as settingsApi from '@/services/settings'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/components/ui/Toast'
import PasswordInput from '@/components/ui/PasswordInput'
import SettingsSection, { Field, inputCls, buttonCls } from './SettingsSection'

const EMPTY = { currentPassword: '', newPassword: '', confirm: '' }

export default function AccountSettings() {
  const { user, refetchMe } = useAuth()
  const toast = useToast()
  const [name, setName] = useState(user?.name || '')
  const [savingName, setSavingName] = useState(false)
  const [pass, setPass] = useState(EMPTY)
  const [savingPass, setSavingPass] = useState(false)

  const setField = (key) => (e) => setPass((p) => ({ ...p, [key]: e.target.value }))
  const mismatch = pass.confirm !== '' && pass.confirm !== pass.newPassword

  const saveName = async (e) => {
    e.preventDefault()
    setSavingName(true)
    try {
      await settingsApi.updateProfile({ name: name.trim() })
      await refetchMe()
      toast('Name updated')
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setSavingName(false)
    }
  }

  const savePassword = async (e) => {
    e.preventDefault()
    if (pass.newPassword !== pass.confirm) return toast('The new passwords do not match', 'error')
    setSavingPass(true)
    try {
      await authApi.changePassword({ currentPassword: pass.currentPassword, newPassword: pass.newPassword })
      setPass(EMPTY)
      toast('Password changed')
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setSavingPass(false)
    }
  }

  return (
    <>
      <SettingsSection title="Profile" description="Your name as it appears to the team.">
        <form onSubmit={saveName} className="space-y-4">
          <Field label="Name">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required autoComplete="name" />
          </Field>
          <Field label="Email" hint="Your sign-in email cannot be changed here.">
            <input className={inputCls} value={user?.email || ''} disabled />
          </Field>
          <button type="submit" disabled={savingName || name.trim() === (user?.name || '')} className={buttonCls}>
            {savingName ? 'Saving…' : 'Save name'}
          </button>
        </form>
      </SettingsSection>

      <SettingsSection title="Password" description="Use at least 8 characters.">
        <form onSubmit={savePassword} className="space-y-4">
          <Field label="Current password">
            <PasswordInput className={inputCls} value={pass.currentPassword} onChange={setField('currentPassword')} required autoComplete="current-password" />
          </Field>
          <Field label="New password">
            <PasswordInput className={inputCls} value={pass.newPassword} onChange={setField('newPassword')} required minLength={8} autoComplete="new-password" />
          </Field>
          <Field label="Confirm new password" hint={mismatch ? 'Does not match the new password yet.' : undefined}>
            <PasswordInput className={inputCls} value={pass.confirm} onChange={setField('confirm')} required autoComplete="new-password" />
          </Field>
          <button type="submit" disabled={savingPass} className={buttonCls}>
            {savingPass ? 'Changing…' : 'Change password'}
          </button>
        </form>
      </SettingsSection>
    </>
  )
}
