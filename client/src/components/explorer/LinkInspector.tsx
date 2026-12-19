import { useMemo, useState, type FormEvent } from 'react'
import { api } from '../../api'
import { useWorkspace } from '../../context/workspace'
import { useAction } from '../../hooks/useAction'
import type { Initiative, Link, LinkStatus } from '../../types'
import { ConfidenceBadge } from '../Badges'
import { ErrorAlert } from '../Status'

const BASIS_LABEL: Record<Link['basis'], string> = {
  jira_key: 'Same Jira key',
  pr_url: 'Links to the pull request',
  branch: 'Branch name',
  time_window: 'Similar wording, close in time',
  semantic: 'Added by you',
}

const STATUS_LABEL: Record<LinkStatus, string> = {
  auto: 'Found automatically',
  confirmed: 'Confirmed',
  rejected: 'Rejected',
  manual: 'Added by you',
}

function LinkRow({ link }: { link: Link }) {
  const { activityById, applyLinkUpdate } = useWorkspace()
  const action = useAction()
  const titleOf = (id: string) => activityById.get(id)?.title ?? id
  const decided = link.status === 'confirmed' || link.status === 'rejected'

  const setStatus = (status: Exclude<LinkStatus, 'manual'>) =>
    void action.run(async () => applyLinkUpdate(await api.setLinkStatus(link.id, status)))

  return (
    <li className={`link-row ${link.status === 'rejected' ? 'is-rejected' : ''}`}>
      <div>
        <p>
          <strong>{titleOf(link.from)}</strong> <span aria-hidden="true">→</span>
          <span className="visually-hidden"> is linked to </span> <strong>{titleOf(link.to)}</strong>
        </p>
        <p className="row small">
          <span className="tag">{STATUS_LABEL[link.status]}</span>
          <ConfidenceBadge confidence={link.confidence} />
          <span>{BASIS_LABEL[link.basis]}</span>
        </p>
        <p className="muted small">{link.reason}</p>
        {action.error && <ErrorAlert message={action.error} />}
      </div>
      <div className="row">
        <button
          type="button"
          className="btn btn-small"
          disabled={action.busy || link.status === 'confirmed'}
          onClick={() => setStatus('confirmed')}
        >
          Confirm
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={action.busy || link.status === 'rejected'}
          onClick={() => setStatus('rejected')}
        >
          Reject
        </button>
        {decided && (
          <button type="button" className="btn btn-small" disabled={action.busy} onClick={() => setStatus('auto')}>
            Reset
          </button>
        )}
      </div>
    </li>
  )
}

function AddLinkForm({ initiative }: { initiative: Initiative }) {
  const { activities, applyLinkUpdate } = useWorkspace()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const action = useAction()
  const listId = `link-targets-${initiative.id}`

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const ok = await action.run(async () => applyLinkUpdate(await api.createLink(from.trim(), to.trim())))
    if (ok) {
      setFrom('')
      setTo('')
    }
  }

  return (
    <form className="add-link" onSubmit={(e) => void submit(e)}>
      <label>
        <span>Link this item (ID)</span>
        <input list={listId} value={from} onChange={(e) => setFrom(e.target.value)} required />
      </label>
      <label>
        <span>To this item (ID)</span>
        <input list={listId} value={to} onChange={(e) => setTo(e.target.value)} required />
      </label>
      <datalist id={listId}>
        {activities.map((a) => (
          <option key={a.id} value={a.id}>
            {a.title}
          </option>
        ))}
      </datalist>
      <button type="submit" className="btn" disabled={action.busy || !from.trim() || !to.trim()}>
        Add link
      </button>
      {action.error && <ErrorAlert message={action.error} />}
    </form>
  )
}

export function LinkInspector({ initiative }: { initiative: Initiative }) {
  const { links } = useWorkspace()
  const related = useMemo(() => {
    const ids = new Set(initiative.activityIds)
    return links.filter((l) => ids.has(l.from) || ids.has(l.to))
  }, [links, initiative.activityIds])

  return (
    <section className="inspector" aria-label={`Links in ${initiative.title}`}>
      <div>
        <h3>Why these items are grouped</h3>
        <p className="muted small">Confirm or reject a link, or add one that was missed. Initiatives regroup straight away.</p>
      </div>
      {related.length === 0 ? (
        <p className="muted">No links recorded for this initiative.</p>
      ) : (
        <ul>
          {related.map((l) => (
            <LinkRow key={l.id} link={l} />
          ))}
        </ul>
      )}
      <AddLinkForm initiative={initiative} />
    </section>
  )
}
