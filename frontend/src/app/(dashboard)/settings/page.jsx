'use client'

import AccountSettings from '@/components/settings/AccountSettings'
import EmailSettings from '@/components/settings/EmailSettings'
import { useAuth } from '@/context/AuthContext'

export default function SettingsPage() {
  const { permissions } = useAuth()

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="border-b border-line pb-5">
        <p className="text-xs font-medium text-muted">Platform</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">Settings</h1>
        <p className="mt-1 text-sm text-muted">Your account and how the system sends email</p>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <AccountSettings />
        </div>
        {permissions.includes('settings:email') && <EmailSettings />}
      </div>
    </div>
  )
}
