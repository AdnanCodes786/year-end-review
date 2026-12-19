import { useState, type FormEvent } from 'react'
import { api } from '../../api'
import { isFirebaseReady, requestGoogleCalendarToken } from '../../auth'
import { useWorkspace } from '../../context/workspace'
import { useConnect } from '../../hooks/useConnect'
import type { Connection } from '../../types'
import { ErrorAlert } from '../Status'
import { ConnectionCard } from './ConnectionCard'

export function CalendarCard({ connection }: { connection: Connection | undefined }) {
  const { range } = useWorkspace()
  const [accessToken, setAccessToken] = useState('')
  const { connect, busy, error, warnings } = useConnect()
  const firebaseReady = isFirebaseReady()

  const connectWithGoogle = () => connect(async () => api.connectCalendar(await requestGoogleCalendarToken(), range))

  const submitToken = async (event: FormEvent) => {
    event.preventDefault()
    const ok = await connect(() => api.connectCalendar(accessToken.trim(), range))
    if (ok) setAccessToken('')
  }

  return (
    <ConnectionCard
      source="calendar"
      connection={connection}
      warnings={warnings}
      reads="Meetings with other people or a video link: title, time, length, number of attendees and the first 400 characters of the description, which is also searched for ticket and pull request links. Never recordings or transcripts. Events marked private in Google stay private here."
    >
      <form onSubmit={(e) => void submitToken(e)} className="form">
        {firebaseReady && (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void connectWithGoogle()}>
            Continue with Google
          </button>
        )}
        <label>
          <span>{firebaseReady ? 'Or paste a Google access token' : 'Google access token (calendar.readonly scope)'}</span>
          <input
            type="password"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            placeholder="ya29.…"
            autoComplete="off"
          />
        </label>
        {error && <ErrorAlert message={error} />}
        <button
          type="submit"
          className={`btn ${firebaseReady ? '' : 'btn-primary'}`}
          disabled={busy || accessToken.trim().length < 20}
        >
          {busy ? 'Loading meetings…' : 'Connect Calendar'}
        </button>
      </form>
    </ConnectionCard>
  )
}
