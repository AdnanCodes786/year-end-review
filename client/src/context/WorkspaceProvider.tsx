import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, errorMessage } from '../api'
import { currentYear, yearRange } from '../format'
import type { Activity, Connection, Correction, DateRange, Initiative, Link, LinkUpdate, Metrics } from '../types'
import { WorkspaceContext, type Workspace } from './workspace'

/** Waits this long after a privacy change, so that marking several items causes one refresh. */
const REFRESH_DELAY_MS = 400

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [range, setRange] = useState<DateRange>(() => yearRange(currentYear()))
  const [connections, setConnections] = useState<Connection[]>([])
  const [activities, setActivities] = useState<Activity[]>([])
  const [initiatives, setInitiatives] = useState<Initiative[]>([])
  const [links, setLinks] = useState<Link[]>([])
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [corrections, setCorrections] = useState<Correction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dataVersion, setDataVersion] = useState(0)

  const refreshTimer = useRef<number>(undefined)
  const latestRefresh = useRef(0)

  const reload = useCallback(async () => {
    window.clearTimeout(refreshTimer.current)
    latestRefresh.current++
    setLoading(true)
    setError(null)
    try {
      const [conn, acts, inits, lnks, mets, corr] = await Promise.all([
        api.connections(),
        api.activities(),
        api.initiatives(),
        api.links(),
        api.metrics(),
        api.corrections(),
      ])
      setCorrections(corr)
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

  /** Loads only what the server derives from the activities. An answer that a newer change made outdated is ignored. */
  const refreshDerived = useCallback(async () => {
    const refresh = ++latestRefresh.current
    try {
      const [inits, lnks, mets, corr] = await Promise.all([
        api.initiatives(),
        api.links(),
        api.metrics(),
        api.corrections(),
      ])
      if (refresh !== latestRefresh.current) return
      setCorrections(corr)
      setInitiatives(inits)
      setLinks(lnks)
      setMetrics(mets)
      setDataVersion((v) => v + 1)
    } catch (e) {
      if (refresh === latestRefresh.current) setError(errorMessage(e))
    }
  }, [])

  useEffect(() => () => window.clearTimeout(refreshTimer.current), [])

  const replaceActivity = useCallback(
    (updated: Activity) => {
      setActivities((list) => list.map((a) => (a.id === updated.id ? updated : a)))
      window.clearTimeout(refreshTimer.current)
      refreshTimer.current = window.setTimeout(() => void refreshDerived(), REFRESH_DELAY_MS)
    },
    [refreshDerived],
  )

  const applyLinkUpdate = useCallback((update: LinkUpdate) => {
    setLinks(update.links)
    setInitiatives(update.initiatives)
    // Links change no other measured number, so nothing needs to be fetched
    setMetrics((m) => m && { ...m, totals: { ...m.totals, linkedInitiatives: update.initiatives.length } })
    setDataVersion((v) => v + 1)
  }, [])

  const applyCorrections = useCallback((updated: Correction[]) => {
    setCorrections(updated)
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
      corrections,
      loading,
      error,
      dataVersion,
      reload,
      setConnections,
      replaceActivity,
      applyLinkUpdate,
      applyCorrections,
    }),
    [range, connections, activities, includedCount, activityById, initiatives, links, metrics, corrections, loading, error, dataVersion, reload, replaceActivity, applyLinkUpdate, applyCorrections],
  )

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}
