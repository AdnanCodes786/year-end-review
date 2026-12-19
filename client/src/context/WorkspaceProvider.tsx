import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, errorMessage } from '../api'
import { currentYear, yearRange } from '../format'
import type { Activity, Connection, DateRange, Initiative, Link, LinkUpdate, Metrics } from '../types'
import { WorkspaceContext, type Workspace } from './workspace'

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [range, setRange] = useState<DateRange>(() => yearRange(currentYear()))
  const [connections, setConnections] = useState<Connection[]>([])
  const [activities, setActivities] = useState<Activity[]>([])
  const [initiatives, setInitiatives] = useState<Initiative[]>([])
  const [links, setLinks] = useState<Link[]>([])
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dataVersion, setDataVersion] = useState(0)

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [conn, acts, inits, lnks, mets] = await Promise.all([
        api.connections(),
        api.activities(),
        api.initiatives(),
        api.links(),
        api.metrics(),
      ])
      setConnections(conn)
      setActivities(acts)
      setInitiatives(inits)
      setLinks(lnks)
      setMetrics(mets)
      setDataVersion((v) => v + 1)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const replaceActivity = useCallback((updated: Activity) => {
    setActivities((list) => list.map((a) => (a.id === updated.id ? updated : a)))
    setDataVersion((v) => v + 1)
  }, [])

  const applyLinkUpdate = useCallback((update: LinkUpdate) => {
    setLinks(update.links)
    setInitiatives(update.initiatives)
    setDataVersion((v) => v + 1)
  }, [])

  const activityById = useMemo(() => new Map(activities.map((a) => [a.id, a])), [activities])

  const includedCount = useMemo(() => activities.filter((a) => !a.private).length, [activities])

  const value = useMemo<Workspace>(
    () => ({
      range,
      setRange,
      connections,
      activities,
      includedCount,
      activityById,
      initiatives,
      links,
      metrics,
      loading,
      error,
      dataVersion,
      reload,
      setConnections,
      replaceActivity,
      applyLinkUpdate,
    }),
    [range, connections, activities, includedCount, activityById, initiatives, links, metrics, loading, error, dataVersion, reload, replaceActivity, applyLinkUpdate],
  )

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}
