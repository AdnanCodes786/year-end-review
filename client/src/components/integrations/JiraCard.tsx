import { useState, type FormEvent } from 'react'
import { api } from '../../api'
import { useWorkspace } from '../../context/workspace'
import { useConnect } from '../../hooks/useConnect'
import type { Connection } from '../../types'
import { ErrorAlert } from '../Status'
import { ConnectionCard } from './ConnectionCard'

export function JiraCard({ connection }: { connection: Connection | undefined }) {
  const { range } = useWorkspace()
  const [siteUrl, setSiteUrl] = useState('')
  const [email, setEmail] = useState('')
  const [apiToken, setApiToken] = useState('')
  const { connect, busy, error, warnings } = useConnect()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const ok = await connect(() => api.connectJira(siteUrl.trim(), email.trim(), apiToken.trim(), range))
    if (ok) setApiToken('')
  }

  return (
    <ConnectionCard
      source="jira"
      connection={connection}
      warnings={warnings}
      reads="Tickets that are or were assigned to you: title, description, status, dates and how often they were reopened."
    >
      <form onSubmit={(e) => void submit(e)} className="form">
        <label>
          <span>Site URL</span>
          <input
            type="url"
            required
            value={siteUrl}
            onChange={(e) => setSiteUrl(e.target.value)}
            placeholder="https://your-team.atlassian.net"
          />
        </label>
        <label>
          <span>Atlassian email</span>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label>
          <span>API token</span>
          <input
            type="password"
            required
            minLength={8}
            value={apiToken}
            onChange={(e) => setApiToken(e.target.value)}
            autoComplete="off"
          />
        </label>
        <p className="muted small">
          Create a token at{' '}
          <a href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noreferrer noopener">
            id.atlassian.com
          </a>
          . It has the same access as your account.
        </p>
        {error && <ErrorAlert message={error} />}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Loading Jira tickets…' : 'Connect Jira'}
        </button>
      </form>
    </ConnectionCard>
  )
}
