import { useMemo, useState } from 'react'
import { api } from '../../api'
import { useWorkspace } from '../../context/workspace'
import { KIND_LABEL, SOURCE_LABEL, formatNumber, repoOf } from '../../format'
import { useAction } from '../../hooks/useAction'
import { SOURCES, type ActivityKind, type BulkPrivacy, type Source } from '../../types'
import { EmptyState, ErrorAlert } from '../Status'
import { ActivityRow } from './ActivityRow'

const PAGE_SIZE = 100
const KINDS = Object.keys(KIND_LABEL) as ActivityKind[]

/** Marks a whole source or repository private, or includes it again. */
function BulkPrivacyForm() {
  const { activities, reload } = useWorkspace()
  const [selectedKey, setSelectedKey] = useState('')
  const bulk = useAction()

  const groups = useMemo(() => {
    const seen = new Map<string, Pick<BulkPrivacy, 'field' | 'value'> & { label: string }>()
    for (const a of activities) {
      seen.set(`source:${a.source}`, { field: 'source', value: a.source, label: `All of ${SOURCE_LABEL[a.source]}` })
      const repo = repoOf(a)
      if (repo) seen.set(`repo:${repo}`, { field: 'repo', value: repo, label: `Repository ${repo}` })
    }
    return [...seen.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [activities])

  const apply = async (isPrivate: boolean) => {
    const selected = groups.find(([key]) => key === selectedKey)?.[1]
    if (!selected) return
    await bulk.run(async () => {
      await api.bulkPrivacy({ field: selected.field, value: selected.value, private: isPrivate })
      await reload()
    })
  }

  return (
    <div className="bulk">
      <label>
        <span>Change privacy for a whole source or repository</span>
        <select value={selectedKey} onChange={(e) => setSelectedKey(e.target.value)}>
          <option value="">Choose one…</option>
          {groups.map(([key, group]) => (
            <option key={key} value={key}>
              {group.label}
            </option>
          ))}
        </select>
      </label>
      <div className="row">
        <button type="button" className="btn" disabled={!selectedKey || bulk.busy} onClick={() => void apply(true)}>
          Make private
        </button>
        <button type="button" className="btn" disabled={!selectedKey || bulk.busy} onClick={() => void apply(false)}>
          Include
        </button>
      </div>
      {bulk.error && <ErrorAlert message={bulk.error} />}
    </div>
  )
}

export function ActivityTimeline() {
  const { activities } = useWorkspace()
  const [source, setSource] = useState<Source | ''>('')
  const [kind, setKind] = useState<ActivityKind | ''>('')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE_SIZE)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return activities.filter(
      (a) =>
        (!source || a.source === source) &&
        (!kind || a.kind === kind) &&
        (!q || [a.title, a.body, a.id].some((text) => text.toLowerCase().includes(q))),
    )
  }, [activities, source, kind, query])

  return (
    <div className="stack">
      <form
        className="toolbar"
        role="search"
        aria-label="Filter activity"
        onSubmit={(e) => e.preventDefault()}
        onChange={() => setLimit(PAGE_SIZE)}
      >
        <label>
          <span>Search</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title, text or ID" />
        </label>
        <label>
          <span>Source</span>
          <select value={source} onChange={(e) => setSource(e.target.value as Source | '')}>
            <option value="">All sources</option>
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Type</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as ActivityKind | '')}>
            <option value="">All types</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
      </form>

      <BulkPrivacyForm />

      <p className="muted small" role="status" aria-live="polite">
        Showing {formatNumber(Math.min(limit, filtered.length))} of {formatNumber(filtered.length)} items, oldest first. Private
        items are never sent to the AI.
      </p>
      {filtered.length === 0 ? (
        <EmptyState title="No matches">Clear a filter or change the search text.</EmptyState>
      ) : (
        <ul>
          {filtered.slice(0, limit).map((a) => (
            <ActivityRow key={a.id} activity={a} />
          ))}
        </ul>
      )}
      {filtered.length > limit && (
        <button type="button" className="btn" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
          Show more
        </button>
      )}
    </div>
  )
}
