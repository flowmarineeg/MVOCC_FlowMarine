'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { FaArrowLeft } from 'react-icons/fa'
import * as masterDataApi from '@/services/masterData'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/components/ui/Toast'
import { PageLoader } from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import MasterDataForm from '@/components/masterdata/MasterDataForm'
import { setDraftClient } from '@/utils/quotationDraft'

function NewClient() {
  const router = useRouter()
  const toast = useToast()
  const { permissions } = useAuth()
  const [saving, setSaving] = useState(false)
  const asked = useSearchParams().get('back') || ''
  // only ever return to a quotation screen
  const back = /^\/export\/quotations(\/[\w-]+)?$/.test(asked) ? asked : '/export/quotations/new'

  const save = async (values) => {
    setSaving(true)
    try {
      const created = await masterDataApi.createCustomer(values)
      toast('Client created', 'success')
      setDraftClient(back, created)
      router.push(back)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="border-b border-line pb-5">
        <Link href={back} className="mb-2 inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-ink">
          <FaArrowLeft className="text-xs" /> Back to the quotation
        </Link>
        <p className="text-xs font-medium text-muted">Pre-Booking</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">New Client</h1>
        <p className="mt-1 text-sm text-muted">Saved to Customers and selected on your quotation</p>
      </div>

      {permissions.includes('masterData:create') ? (
        <MasterDataForm title="Client details" fields={masterDataApi.CUSTOMER_FORM_FIELDS} item={null} onSave={save} onClose={() => router.push(back)} saving={saving} />
      ) : (
        <EmptyState title="Not authorized" message="You don't have permission to create clients." />
      )}
    </div>
  )
}

export default function NewClientPage() {
  return (
    <Suspense fallback={<div className="p-6"><PageLoader /></div>}>
      <NewClient />
    </Suspense>
  )
}
