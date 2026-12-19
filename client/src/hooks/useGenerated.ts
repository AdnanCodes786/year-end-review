import { useCallback, useState } from 'react'
import { errorMessage } from '../api'

export interface Generated<T> {
  data: T | null
  /** True when data was produced before the workspace data last changed. */
  stale: boolean
  running: boolean
  error: string | null
  run: () => Promise<void>
}

/** Runs a slow generation call and remembers which data version it was produced from. */
export function useGenerated<T>(generate: () => Promise<T>, dataVersion: number): Generated<T> {
  const [result, setResult] = useState<{ data: T; version: number } | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async () => {
    setRunning(true)
    setError(null)
    try {
      setResult({ data: await generate(), version: dataVersion })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setRunning(false)
    }
  }, [generate, dataVersion])

  return {
    data: result?.data ?? null,
    stale: result !== null && result.version !== dataVersion,
    running,
    error,
    run,
  }
}
