'use client'

import { useParams } from 'next/navigation'
import RoleEditorPage from '@/components/team/RoleEditorPage'

export default function EditRolePage() {
  const { id } = useParams()
  return <RoleEditorPage key={id} roleId={id} />
}
