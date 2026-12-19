import { createContext, useContext } from 'react'
import type { Activity, Connection, Correction, DateRange, Initiative, Link, LinkUpdate, Metrics } from '../types'

export interface Workspace {
  range: DateRange
  setRange: (range: DateRange) => void
  connections: Connection[]
  activities: Activity[]
  /** Activities that are not private: the ones metrics and AI may use. */
  includedCount: number
  activityById: ReadonlyMap<string, Activity>
  initiatives: Initiative[]
  links: Link[]
  metrics: Metrics | null
  corrections: Correction[]
  loading: boolean
  error: string | null
  /** Increments whenever analysed data changes, so AI results can be marked stale. */
  dataVersion: number
  reload: () => Promise<void>
  setConnections: (connections: Connection[]) => void
  replaceActivity: (activity: Activity) => void
  applyLinkUpdate: (update: LinkUpdate) => void
  applyCorrections: (corrections: Correction[]) => void
}

export const WorkspaceContext = createContext<Workspace | null>(null)

export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext)
  if (!workspace) throw new Error('useWorkspace must be used inside WorkspaceProvider')
  return workspace
}
