'use client'

import Link from 'next/link'
import { FaArrowLeft } from 'react-icons/fa'
import { useAuth } from '@/context/AuthContext'
import EmptyState from '@/components/ui/EmptyState'
import ImportContainers from '@/components/stock/ImportContainers'

export default function ImportStockPage() {
  const { permissions } = useAuth()

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="border-b border-line pb-5">
        <Link href="/stock" className="mb-2 inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-ink">
          <FaArrowLeft className="text-xs" /> Back to stock
        </Link>
        <p className="text-xs font-medium text-muted">Reference Data</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">Import Container Stock</h1>
        <p className="mt-1 text-sm text-muted">Register containers from an Excel sheet</p>
      </div>

      {permissions.includes('masterData:create') ? <ImportContainers /> : <EmptyState title="Not authorized" message="You don't have permission to add stock." />}
    </div>
  )
}
