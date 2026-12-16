'use client'

import { useEffect, useState } from 'react'
import * as settingsApi from '@/services/settings'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/components/ui/Toast'
import { PageLoader } from '@/components/ui/Spinner'
import PasswordInput from '@/components/ui/PasswordInput'
import Modal from '@/components/ui/Modal'
import Select from '@/components/ui/Select'
import SettingsSection, { Field, inputCls, buttonCls, secondaryCls } from './SettingsSection'

const PRESETS = {
  gmail: { label: 'Gmail / Google Workspace', host: 'smtp.gmail.com', port: 465 },
  outlook: { label: 'Outlook / Microsoft 365', host: 'smtp.office365.com', port: 587 },
  custom: { label: 'Other SMTP server', host: '', port: 587 },
}
const toForm = (s) => ({
  host: s.host || PRESETS.gmail.host,
  port: s.port || PRESETS.gmail.port,
  username: s.username || '',
  password: '',
  fromName: s.fromName || '',
  fromEmail: s.fromEmail || '',
})

export default function EmailSettings() {
  const { user } = useAuth()
  const toast = useToast()
  const [saved, setSaved] = useState(null)
  const [form, setForm] = useState(null)
  const [testTo, setTestTo] = useState(user?.email || '')
  const [busy, setBusy] = useState('')
  const [loadError, setLoadError] = useState('')
  const [removeOpen, setRemoveOpen] = useState(false)

  const apply = (settings) => {
    setSaved(settings)
    setForm(toForm(settings))
  }

  useEffect(() => {
    settingsApi.getEmailSettings().then(apply).catch((err) => setLoadError(err.message))
  }, [])

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const run = async (name, action, done) => {
    setBusy(name)
    try {
      await action()
      toast(done)
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy('')
    }
  }

  const save = (e) => {
    e.preventDefault()
    run('save', async () => apply(await settingsApi.saveEmailSettings({ ...form, port: Number(form.port) })), 'Email settings saved')
  }

  const remove = async () => {
    await run('remove', async () => apply(await settingsApi.deleteEmailSettings()), 'Email account removed')
    setRemoveOpen(false)
  }

  let content = <PageLoader />
  if (loadError) content = <p className="text-sm text-brick">{loadError}</p>
  if (saved && form) {
    const preset = Object.keys(PRESETS).find((k) => PRESETS[k].host === form.host) || 'custom'
    const dirty = JSON.stringify(form) !== JSON.stringify(toForm(saved))
    content = (
      <>
        <p className="mb-4 text-sm text-ink" data-testid="smtp-status">
          {saved.source === 'database' && 'Emails are sent with the account saved below.'}
          {saved.source === 'env' && 'Emails are sent with the server settings from the backend environment. Saving here replaces them.'}
          {saved.source === 'none' && 'No email account is set up, so emails are not sent yet.'}
        </p>

        <form onSubmit={save} className="space-y-4">
          <Field label="Provider">
            <Select
              ariaLabel="Provider"
              options={Object.entries(PRESETS).map(([key, p]) => ({ value: key, label: p.label }))}
              value={preset}
              onChange={(key) => {
                const { host, port } = PRESETS[key]
                setForm((f) => ({ ...f, host, port }))
              }}
            />
          </Field>

          {preset === 'gmail' && (
            <div className="border border-line bg-paper p-3 text-sm text-muted">
              <p className="mb-1 font-medium text-ink">How to get a Gmail app password</p>
              <ol className="list-decimal space-y-0.5 pl-5">
                <li>Turn on 2-Step Verification in your Google Account security settings.</li>
                <li>
                  Open{' '}
                  <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="text-rust underline">App passwords</a>
                  {' '}and create one for this app.
                </li>
                <li>Paste the 16-character password below. Your normal Google password will not work.</li>
              </ol>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label="SMTP host"><input className={inputCls} value={form.host} onChange={set('host')} required /></Field>
            </div>
            <Field label="Port" hint="465 (SSL) or 587 (TLS)">
              <input className={inputCls} type="number" min={1} max={65535} value={form.port} onChange={set('port')} required />
            </Field>
          </div>
          <Field label="Email address (username)">
            <input className={inputCls} value={form.username} onChange={set('username')} required autoComplete="off" placeholder="you@company.com" />
          </Field>
          <Field label="App password" hint={saved.hasPassword ? 'A password is saved. Leave empty to keep it.' : 'Stored encrypted and never shown again.'}>
            <PasswordInput className={inputCls} value={form.password} onChange={set('password')} autoComplete="new-password" />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Sender name (optional)"><input className={inputCls} value={form.fromName} onChange={set('fromName')} maxLength={100} placeholder="NVOCC Ops" /></Field>
            <Field label="Sender email (optional)" hint="Defaults to the username."><input className={inputCls} type="email" value={form.fromEmail} onChange={set('fromEmail')} /></Field>
          </div>

          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={!!busy} className={buttonCls}>{busy === 'save' ? 'Saving…' : 'Save email settings'}</button>
            {saved.source === 'database' && (
              <button type="button" onClick={() => setRemoveOpen(true)} disabled={!!busy} className={secondaryCls}>Remove account</button>
            )}
          </div>
        </form>

        <div className="mt-6 border-t border-line pt-5">
          <Field label="Send a test email to" hint={dirty && saved.source === 'database' ? 'Save your changes first: the test uses the saved settings.' : undefined}>
            <span className="flex flex-col gap-3 sm:flex-row">
              <input className={inputCls} type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
              <button
                type="button"
                disabled={!!busy || !testTo || saved.source === 'none'}
                onClick={() => run('test', () => settingsApi.sendTestEmail(testTo), 'Test email sent')}
                className={`${secondaryCls} shrink-0`}
              >
                {busy === 'test' ? 'Sending…' : 'Send test'}
              </button>
            </span>
          </Field>
        </div>
      </>
    )
  }

  return (
    <SettingsSection title="Email sending (SMTP)" description="Used for invitations, password resets and pre-alerts.">
      {content}
      <Modal
        isOpen={removeOpen}
        onClose={() => setRemoveOpen(false)}
        onConfirm={remove}
        title="Remove the email account?"
        message="The saved SMTP account and its password will be deleted."
        confirmLabel="Remove"
        danger
        loading={busy === 'remove'}
      />
    </SettingsSection>
  )
}
