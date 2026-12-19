import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '../api'
import type { AiResults, ResultKind } from '../types'

export interface Generated<T> {
  data: T | null
  /** True when the synced data has changed since this was generated. */
  stale: boolean
  /** True until the saved result has been looked up. */
  loading: boolean
  running: boolean
  error: string | null
  run: () => Promise<void>
}

/** Loads the saved AI result of one kind and generates a new one on request. */
export function useGenerated<K extends ResultKind>(kind: K, dataVersion: number): Generated<AiResults[K]> {
  const [result, setResult] = useState<{ data: AiResults[K] | null; stale: boolean } | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const latestRequest = useRef(0)

  useEffect(() => {
    const request = ++latestRequest.current
    api
      .savedResult(kind)
      .then((saved) => {
        if (request === latestRequest.current) setResult(saved)
      })
      .catch((e: unknown) => {
        if (request !== latestRequest.current) return
        setResult({ data: null, stale: false })
        setError(errorMessage(e))
      })
  }, [kind, dataVersion])

  const run = useCallback(async () => {
    latestRequest.current++ // a lookup still in flight must not replace the new result
    setRunning(true)
    setError(null)
    try {
      setResult({ data: await api.generate(kind), stale: false })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setRunning(false)
    }
  }, [kind])

  return { data: result?.data ?? null, stale: result?.stale ?? false, loading: result === null, running, error, run }
}
