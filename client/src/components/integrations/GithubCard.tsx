import { useState, type FormEvent } from 'react'
import { api } from '../../api'
import { useWorkspace } from '../../context/workspace'
import { useConnect } from '../../hooks/useConnect'
import type { Connection } from '../../types'
import { ErrorAlert } from '../Status'
import { ConnectionCard } from './ConnectionCard'

export function GithubCard({ connection }: { connection: Connection | undefined }) {
  const { range } = useWorkspace()
  const [profile, setProfile] = useState('')
  const [token, setToken] = useState('')
  const { connect, busy, error, warnings } = useConnect()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const ok = await connect(() => api.connectGithub(profile.trim(), token.trim(), range))
    if (ok) {
      setProfile('')
      setToken('')
    }
  }

  return (
    <ConnectionCard
      source="github"
      connection={connection}
      warnings={warnings}
      startOpen
      reads="Pull requests, commits, issues and code reviews. A username covers public work; add a read-only token to include private repositories."
    >
      <form onSubmit={(e) => void submit(e)} className="form">
        <label>
          <span>GitHub username or profile URL</span>
          <input value={profile} onChange={(e) => setProfile(e.target.value)} placeholder="octocat" autoComplete="off" />
        </label>
        <label>
          <span>Read-only token (optional, for private repositories)</span>
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="github_pat_…"
            autoComplete="off"
          />
        </label>
        {error && <ErrorAlert message={error} />}
        <button type="submit" className="btn btn-primary" disabled={busy || (!profile.trim() && !token.trim())}>
          {busy ? 'Loading GitHub activity…' : 'Connect GitHub'}
        </button>
      </form>
    </ConnectionCard>
  )
}
