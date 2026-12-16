'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { FaArrowLeft } from 'react-icons/fa'
import * as rbacApi from '@/services/rbac'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/components/ui/Toast'
import { PageLoader } from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import RoleForm from './RoleForm'

// The full-page role editor: without `roleId` it creates a role.
export default function RoleEditorPage({ roleId }) {
  const router = useRouter()
  const toast = useToast()
  const { permissions, refetchMe } = useAuth()
  const allowed = permissions.includes(roleId ? 'role:update' : 'role:create')

  const [data, setData] = useState(null) // { role, catalog }
  const [error, setError] = useState('')

  useEffect(() => {
    if (!allowed) return
    Promise.all([rbacApi.getRoles({ cache: false }), rbacApi.getPermissions()])
      .then(([roles, catalog]) => {
        const role = roleId ? roles.find((r) => r._id === roleId) : null
        if (roleId && !role) setError('This role no longer exists.')
        else setData({ role, catalog })
      })
      .catch((err) => setError(err.message))
  }, [allowed, roleId])

  const handleSave = async (values) => {
    if (roleId) await rbacApi.updateRole(roleId, values)
    else await rbacApi.createRole(values)
    await refetchMe() // the edited role may be the viewer's own
    toast(roleId ? 'Role updated' : 'Role created', 'success')
    router.push('/team/roles')
  }

  let content = <PageLoader />
  if (!allowed) content = <EmptyState title="Not authorized" message="You don't have permission to edit roles." />
  else if (error) content = <EmptyState title="Role unavailable" message={error} />
  else if (data) content = <RoleForm role={data.role} permissionsCatalog={data.catalog} onSave={handleSave} />

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="border-b border-line pb-5">
        <Link href="/team/roles" className="mb-2 inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-ink">
          <FaArrowLeft className="text-xs" /> Back to roles
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{roleId ? 'Edit role' : 'New role'}</h1>
        <p className="mt-1 text-sm text-muted">Choose what people with this role can see and do</p>
      </div>
      {content}
    </div>
  )
}
