'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { FaArrowLeft, FaTrash } from 'react-icons/fa'
import * as stockApi from '@/services/stock'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/components/ui/Toast'
import { PageLoader } from '@/components/ui/Spinner'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'

// The containers of one type, held for one carrier at one depot.
export default function ContainersPage() {
  const { type, carrier, depot } = useParams()
  const { permissions } = useAuth()
  const toast = useToast()
  const canUpdate = permissions.includes('masterData:update')
  const [group, setGroup] = useState(null)
  const [containers, setContainers] = useState([])
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = () => {
    const filter = { containerType: type, nvocc: carrier, depot }
    Promise.all([stockApi.getStockOverview(filter), stockApi.getContainers(filter)])
      .then(([rows, list]) => {
        setGroup(rows[0] || null)
        setContainers(list)
      })
      .catch((err) => toast(err.message, 'error'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, carrier, depot])

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await stockApi.deleteContainer(deleteTarget._id)
      toast('Container deleted', 'success')
      setDeleteTarget(null)
      load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="border-b border-line pb-5">
        <Link href="/stock" className="mb-2 inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-ink">
          <FaArrowLeft className="text-xs" /> Back to stock
        </Link>
        <p className="text-xs font-medium text-muted">Reference Data</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">{group ? `${group.containerType.code} — ${group.nvocc.name} — ${group.depot.name}` : 'Containers'}</h1>
        {group && <p className="mt-1 text-sm text-muted">{group.containerType.label} · {group.available} of {group.total} available</p>}
      </div>

      <div className="card-surface border border-line bg-card">
            <div className="overflow-x-auto">
              {loading ? (
                <PageLoader />
              ) : containers.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">No containers found.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b-2 border-ink text-left font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                      <th className="px-3 py-2">Container Number</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Booking</th>
                      <th className="px-3 py-2">Seal Number</th>
                      <th className="px-3 py-2">Container Status</th>
                      {canUpdate && <th className="px-3 py-2 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {containers.map((c) => (
                      <tr key={c._id} className="border-b border-line last:border-0">
                        <td className="px-3 py-2 font-mono text-ink">{c.containerNumber}</td>
                        <td className="px-3 py-2"><Badge value={c.status} /></td>
                        <td className="px-3 py-2 text-ink">{c.booking?.jobNo || '-'}</td>
                        <td className="px-3 py-2 font-mono text-ink">{c.sealNumber || '-'}</td>
                        <td className="px-3 py-2 text-ink">{c.containerStatus || '-'}</td>
                        {canUpdate && (
                          <td className="px-3 py-2">
                            <div className="flex justify-end">
                              <button
                                onClick={() => setDeleteTarget(c)}
                                disabled={c.status === 'allocated'}
                                className="flex h-8 w-8 items-center justify-center text-muted transition-colors hover:bg-brick/10 hover:text-brick disabled:opacity-30"
                                title={c.status === 'allocated' ? 'Allocated — cannot delete' : 'Delete'}
                              >
                                <FaTrash className="text-xs" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
      </div>

      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete this container?"
        message={`This will permanently delete container "${deleteTarget?.containerNumber || ''}" from stock. This cannot be undone.`}
        confirmLabel="Delete container"
        danger
        loading={deleting}
      />
    </div>
  )
}
