import { useCallback, useState } from 'react'
import { api, errorMessage } from '../api'
import { useWorkspace } from '../context/workspace'
import type { SyncResult } from '../types'

export function useSync() {
  const { range, reload } = useWorkspace()
  const [syncing, setSyncing] = useState(false)
  const [result, setResult] = useState<SyncResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const sync = useCallback(async () => {
    setSyncing(true)
    setError(null)
    try {
      setResult(await api.sync(range))
      await reload()
    } catch (e) {
      setResult(null)
      setError(errorMessage(e))
    } finally {
      setSyncing(false)
    }
  }, [range, reload])

  return { sync, syncing, result, error }
}
