'use client'

import { useState } from 'react'
import { FaTimes } from 'react-icons/fa'
import Select from '@/components/ui/Select'

// Invite form shown above the members table.
export default function InviteForm({ onClose, onInvite, roles = [], submitting = false }) {
  const [email, setEmail] = useState('')
  const [roleId, setRoleId] = useState('')
  const [error, setError] = useState('')

  const roleOptions = roles.map((r) => ({ value: r._id, label: r.name }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    try {
      await onInvite({ email, roleId })
      setEmail('')
      setRoleId('')
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <section data-testid="form-panel" aria-label="Invite teammate" className="card-surface border border-line bg-card p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-base font-semibold text-ink">Invite teammate</h3>
        <button type="button" onClick={onClose} aria-label="Close form" className="text-muted transition-colors hover:text-ink">
          <FaTimes />
        </button>
      </div>
      <form onSubmit={handleSubmit} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[2fr_1fr_auto]">
        <div>
          <label htmlFor="invite-email" className="mb-1.5 block text-xs font-medium text-muted">Email</label>
          <input
            id="invite-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full border border-ink/30 bg-paper px-3.5 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-rust"
          />
        </div>
        <Select label="Role" required placeholder="Select role" options={roleOptions} value={roleId} onChange={setRoleId} />
        <button
          type="submit"
          disabled={submitting || !roleId}
          className="bg-rust px-4 py-2.5 text-sm font-semibold text-card transition-colors hover:bg-rust-dark disabled:opacity-50"
        >
          {submitting ? 'Sending…' : 'Send invitation'}
        </button>
        {error && <p className="col-span-full font-mono text-xs text-brick">{error}</p>}
      </form>
    </section>
  )
}
