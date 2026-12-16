'use client'

import { useState } from 'react'
import Link from 'next/link'
import { FaLock } from 'react-icons/fa'

const inputCls = 'w-full border border-ink/30 bg-paper px-3.5 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-rust disabled:opacity-60'
const labelCls = 'mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted'

export default function RoleForm({ role, permissionsCatalog = [], onSave }) {
  const [name, setName] = useState(role?.name || '')
  const [description, setDescription] = useState(role?.description || '')
  const [selected, setSelected] = useState(() => new Set(role?.permissions || []))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const groups = permissionsCatalog.reduce((acc, p) => {
    acc[p.group] = acc[p.group] || []
    acc[p.group].push(p)
    return acc
  }, {})

  // checks or unchecks several keys at once
  const setKeys = (keys, on) =>
    setSelected((prev) => {
      const next = new Set(prev)
      keys.forEach((k) => (on ? next.add(k) : next.delete(k)))
      return next
    })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      await onSave({ name, description, permissions: Array.from(selected) })
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="card-surface grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
        <div>
          <label htmlFor="role-name" className={labelCls}>
            Name {role?.isSystem && <FaLock className="text-[10px]" title="System role: the name is fixed" />}
          </label>
          <input id="role-name" value={name} onChange={(e) => setName(e.target.value)} disabled={role?.isSystem} required className={inputCls} />
        </div>
        <div>
          <label htmlFor="role-description" className={labelCls}>Description</label>
          <input id="role-description" value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Object.entries(groups).map(([group, perms]) => {
          const keys = perms.map((p) => p.key)
          const all = keys.every((k) => selected.has(k))
          return (
            <fieldset key={group} className="card-surface p-5">
              <div className="mb-3 flex items-center justify-between border-b border-line pb-2">
                <span className="text-sm font-semibold text-ink">{group}</span>
                <label className="flex items-center gap-2 text-xs text-muted">
                  <input type="checkbox" checked={all} onChange={() => setKeys(keys, !all)} className="h-4 w-4 accent-rust" aria-label={`All ${group} permissions`} />
                  All
                </label>
              </div>
              <div className="space-y-2">
                {perms.map((p) => (
                  <label key={p.key} className="flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={selected.has(p.key)} onChange={() => setKeys([p.key], !selected.has(p.key))} className="h-4 w-4 accent-rust" />
                    {p.label}
                  </label>
                ))}
              </div>
            </fieldset>
          )
        })}
      </div>

      {error && <p className="text-sm text-brick">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className="bg-rust px-6 py-2.5 text-sm font-semibold text-card transition-colors hover:bg-rust-dark disabled:opacity-50">
          {saving ? 'Saving…' : 'Save role'}
        </button>
        <Link href="/team/roles" className="border border-ink/30 px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-ink/5">Cancel</Link>
        <span className="text-sm text-muted">{selected.size} permission{selected.size === 1 ? '' : 's'} selected</span>
      </div>
    </form>
  )
}
