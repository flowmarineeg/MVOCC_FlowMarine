'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FaArrowLeft } from 'react-icons/fa'
import * as masterDataApi from '@/services/masterData'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/components/ui/Toast'
import { PageLoader } from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import AddStockForm from '@/components/stock/AddStockForm'

export default function AddStockPage() {
  const router = useRouter()
  const toast = useToast()
  const { permissions } = useAuth()
  const [lists, setLists] = useState(null)

  useEffect(() => {
    Promise.all([masterDataApi.getContainerTypes(), masterDataApi.getNvoccs(), masterDataApi.getDepots()])
      .then(([containerTypes, nvoccs, depots]) => setLists({ containerTypes, nvoccs, depots }))
      .catch((err) => toast(err.message, 'error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="border-b border-line pb-5">
        <Link href="/stock" className="mb-2 inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-ink">
          <FaArrowLeft className="text-xs" /> Back to stock
        </Link>
        <p className="text-xs font-medium text-muted">Reference Data</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">Add Stock</h1>
        <p className="mt-1 text-sm text-muted">Register containers at a depot</p>
      </div>

      {!permissions.includes('masterData:create') ? (
        <EmptyState title="Not authorized" message="You don't have permission to add stock." />
      ) : !lists ? (
        <PageLoader />
      ) : (
        <AddStockForm {...lists} onAdded={() => router.push('/stock')} />
      )}
    </div>
  )
}
