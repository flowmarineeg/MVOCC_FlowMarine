'use client'

import { createContext, useContext, useState, useCallback, useMemo } from 'react'
import { clearCache } from '@/services/cache'

const DataCacheContext = createContext(null)

// Gives the UI control over the data cache (services/cache.js): `refresh()` drops everything and
// remounts the open page (keyed on `version`) so it loads again from the server.
export function DataCacheProvider({ children }) {
  const [version, setVersion] = useState(0)

  const refresh = useCallback(() => {
    clearCache()
    setVersion((v) => v + 1)
  }, [])

  const value = useMemo(() => ({ version, refresh }), [version, refresh])
  return <DataCacheContext.Provider value={value}>{children}</DataCacheContext.Provider>
}

export const useDataCache = () => {
  const ctx = useContext(DataCacheContext)
  if (!ctx) throw new Error('useDataCache must be used within DataCacheProvider')
  return ctx
}
