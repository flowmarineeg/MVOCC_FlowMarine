'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Sidebar from '@/components/layout/Sidebar'
import TopBar from '@/components/layout/TopBar'
import { ToastProvider } from '@/components/ui/Toast'
import { PageLoader } from '@/components/ui/Spinner'
import { useAuth } from '@/context/AuthContext'
import { DataCacheProvider, useDataCache } from '@/context/DataCacheContext'

// Remounts the open page when the user asks for fresh data.
function Content({ children }) {
  const { version } = useDataCache()
  return <main key={version} className="flex-1 overflow-y-auto">{children}</main>
}

export default function DashboardLayout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && !user) router.replace('/login')
  }, [loading, user, router])

  if (loading || !user) {
    return (
      <div className="flex h-screen items-center justify-center bg-paper">
        <PageLoader />
      </div>
    )
  }

  return (
    <ToastProvider>
    <DataCacheProvider>
      <div className="flex h-screen overflow-hidden bg-paper">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <div className="flex-1 flex flex-col min-w-0">
          <TopBar onMenuClick={() => setSidebarOpen(true)} />
          <Content>{children}</Content>
        </div>
      </div>
    </DataCacheProvider>
    </ToastProvider>
  )
}
