import { useCallback, useState } from 'react'
import { useWorkspace } from '../context/workspace'
import { usefulWarnings } from '../format'
import type { Connection } from '../types'
import { useAction } from './useAction'

/** Connects a source. The server loads its data in the same request, so the workspace is reloaded afterwards. */
export function useConnect() {
  const { reload } = useWorkspace()
  const { run, busy, error } = useAction()
  const [warnings, setWarnings] = useState<string[]>([])

  const connect = useCallback(
    (request: () => Promise<Connection>) => {
      setWarnings([])
      return run(async () => {
        const connection = await request()
        setWarnings(usefulWarnings(connection.warnings ?? []))
        await reload()
      })
    },
    [run, reload],
  )

  return { connect, busy, error, warnings }
}
