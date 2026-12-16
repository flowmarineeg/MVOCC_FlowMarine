'use client'

import { useState } from 'react'
import * as stockApi from '@/services/stock'
import { useToast } from '@/components/ui/Toast'
import Select from '@/components/ui/Select'

export default function AddStockForm({ onAdded, containerTypes = [], nvoccs = [], depots = [] }) {
  const toast = useToast()
  const [containerType, setContainerType] = useState('')
  const [nvocc, setNvocc] = useState('')
  const [depot, setDepot] = useState('')
  const [quantity, setQuantity] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const typeOptions = containerTypes.map((t) => ({ value: t._id, label: `${t.code} — ${t.label}` }))
  const nvoccOptions = nvoccs.map((n) => ({ value: n._id, label: n.name }))
  const depotOptions = depots.map((d) => ({ value: d._id, label: d.name }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!containerType || !nvocc || !depot) {
      setError('Select a carrier, a depot, and a container type')
      return
    }
    const qty = Number(quantity)
    if (!Number.isInteger(qty) || qty < 1) {
      setError('Quantity must be a whole number of at least 1')
      return
    }
    setSaving(true)
    try {
      const data = await stockApi.quickAddStock({ containerType, nvocc, depot, quantity: qty })
      toast(`${data.createdCount} container(s) added to stock`, 'success')
      onAdded?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section data-testid="form-panel" className="card-surface max-w-3xl border border-line bg-card p-5 sm:p-6">
      <p className="mb-4 text-sm text-muted">
        Registers new container units without real container numbers — use Excel import instead when you have actual numbers to record.
      </p>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select label="Carrier" options={nvoccOptions} value={nvocc} onChange={setNvocc} placeholder="Select carrier" required />
              <Select label="Depot" options={depotOptions} value={depot} onChange={setDepot} placeholder="Select depot" required />
              <Select label="Container Type" options={typeOptions} value={containerType} onChange={setContainerType} placeholder="Select container type" required />
              <div>
                <label className="mb-1.5 block font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                  Quantity <span className="text-rust">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  required
                  className="w-full border border-ink/30 bg-paper px-3.5 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-rust"
                />
              </div>
              {error && <p className="col-span-full font-mono text-xs text-brick">{error}</p>}
              <button
                type="submit"
                disabled={saving}
                className="col-span-full justify-self-start bg-rust px-4 py-2.5 text-sm font-semibold text-card transition-colors hover:bg-rust-dark disabled:opacity-50"
              >
                {saving ? 'Adding…' : 'Add Stock'}
              </button>
            </form>
    </section>
  )
}
