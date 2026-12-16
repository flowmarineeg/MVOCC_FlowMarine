'use client'

import { useEffect, useState } from 'react'
import { FaPlus, FaTimes } from 'react-icons/fa'
import * as teamApi from '@/services/team'
import * as rbacApi from '@/services/rbac'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/components/ui/Toast'
import { PageLoader } from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import MemberTable from '@/components/team/MemberTable'
import InvitationTable from '@/components/team/InvitationTable'
import InviteForm from '@/components/team/InviteForm'
import Modal from '@/components/ui/Modal'

const TABS = [
  { key: 'members', label: 'Members' },
  { key: 'invitations', label: 'Invitations' },
]

export default function TeamPage() {
  const { user, permissions } = useAuth()
  const toast = useToast()
  const canInvite = permissions.includes('team:invite')
  const canManage = permissions.includes('team:update')

  const [tab, setTab] = useState('members')
  const [members, setMembers] = useState([])
  const [invitations, setInvitations] = useState([])
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const load = () => {
    Promise.all([
      teamApi.getMembers({ limit: 100 }),
      teamApi.getInvitations({ limit: 100 }),
      canInvite || canManage ? rbacApi.getRoles() : Promise.resolve([]),
    ])
      .then(([membersRes, invitationsRes, rolesRes]) => {
        setMembers(membersRes.members)
        setInvitations(invitationsRes.invitations)
        setRoles(rolesRes)
      })
      .catch((err) => toast(err.message, 'error'))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleInvite = async (data) => {
    setInviting(true)
    try {
      await teamApi.inviteMember(data)
      toast('Invitation sent', 'success')
      setInviteOpen(false)
      load()
    } finally {
      setInviting(false)
    }
  }

  const handleChangeRole = async (id, roleId) => {
    setBusyId(id)
    try {
      await teamApi.updateMemberRole(id, { roleId })
      toast('Role updated', 'success')
      load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleDeactivate = async (id) => {
    setBusyId(id)
    try {
      await teamApi.deactivateMember(id)
      toast('Member deactivated', 'success')
      load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleReactivate = async (id) => {
    setBusyId(id)
    try {
      await teamApi.reactivateMember(id)
      toast('Member reactivated', 'success')
      load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    setDeleting(true)
    try {
      await teamApi.deleteMember(deleteTarget._id)
      toast('Member deleted', 'success')
      setDeleteTarget(null)
      load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setDeleting(false)
    }
  }

  const handleResend = async (id) => {
    setBusyId(id)
    try {
      await teamApi.resendInvitation(id)
      toast('Invitation resent', 'success')
      load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleRevoke = async (id) => {
    setBusyId(id)
    try {
      await teamApi.revokeInvitation(id)
      toast('Invitation revoked', 'success')
      load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-4 border-b border-line pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-muted">Platform</p>
          <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">Team</h1>
          <p className="mt-1 text-sm text-muted">Members and pending invitations</p>
        </div>
        {canInvite && (
          <button
            onClick={() => setInviteOpen((o) => !o)}
            aria-expanded={inviteOpen}
            className="flex items-center gap-2 self-start bg-rust px-4 py-2.5 text-sm font-semibold text-card transition-colors hover:bg-rust-dark"
          >
            {inviteOpen ? <><FaTimes /> Hide form</> : <><FaPlus /> Invite teammate</>}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1 border-b border-line" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            role="tab"
            aria-selected={tab === t.key}
            className="tab px-4 py-2.5 text-xs font-semibold"
          >
            {t.label}
          </button>
        ))}
      </div>

      {inviteOpen && <InviteForm onClose={() => setInviteOpen(false)} onInvite={handleInvite} roles={roles} submitting={inviting} />}

      {loading ? (
        <PageLoader />
      ) : tab === 'members' ? (
        members.length === 0 ? (
          <EmptyState title="No members yet" message="Invite your first teammate to get started." />
        ) : (
          <MemberTable
            members={members}
            roles={roles}
            currentUserId={user?._id}
            canManage={canManage}
            onChangeRole={handleChangeRole}
            onDeactivate={handleDeactivate}
            onReactivate={handleReactivate}
            onDeleteRequest={setDeleteTarget}
            busyId={busyId}
          />
        )
      ) : invitations.length === 0 ? (
        <EmptyState title="No invitations" message="Invitations you send will show up here." />
      ) : (
        <InvitationTable invitations={invitations} canInvite={canInvite} onResend={handleResend} onRevoke={handleRevoke} busyId={busyId} />
      )}


      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete this member?"
        message={`This will permanently delete "${deleteTarget?.name || deleteTarget?.email || ''}". This cannot be undone.`}
        confirmLabel="Delete member"
        danger
        loading={deleting}
      />
    </div>
  )
}
