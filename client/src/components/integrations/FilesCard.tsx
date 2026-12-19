import { useRef, useState, type FormEvent } from 'react'
import { api } from '../../api'
import { useWorkspace } from '../../context/workspace'
import { useConnect } from '../../hooks/useConnect'
import type { Connection, DateRange } from '../../types'
import { ErrorAlert } from '../Status'
import { ConnectionCard } from './ConnectionCard'

const FILE_TYPES = '.txt,.md,.markdown,.csv,.tsv,.ics'

const today = () => {
  const now = new Date()
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
}

/** Adds the user's own notes and files. Unlike the other sources it stays open, since files are added over time. */
export function FilesCard({ connection }: { connection: Connection | undefined }) {
  const { setRange } = useWorkspace()
  const [text, setText] = useState('')
  const [date, setDate] = useState(today)
  const { connect, busy, error, warnings } = useConnect()
  const fileInput = useRef<HTMLInputElement>(null)

  /** Sends the files one after another, and reports the messages of all of them. */
  const importAll = (files: { name: string; read: () => Promise<string> }[]) =>
    connect(async () => {
      let result: (Connection & { range: DateRange }) | undefined
      const messages: string[] = []
      for (const { name, read } of files) {
        result = await api.importText(name, await read(), date || today())
        messages.push(...(result.warnings ?? []))
      }
      if (!result) throw new Error('Choose a file first.')
      setRange(result.range)
      return { ...result, warnings: [...new Set(messages)] }
    })

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return
    await importAll([...list].map((file) => ({ name: file.name, read: () => file.text() })))
    if (fileInput.current) fileInput.current.value = '' // lets the same file be chosen again
  }

  const addText = async (event: FormEvent) => {
    event.preventDefault()
    if (await importAll([{ name: 'Pasted note', read: async () => text }])) setText('')
  }

  return (
    <ConnectionCard
      source="files"
      connection={connection}
      warnings={warnings}
      alwaysOpen
      reads="Journal notes, retrospectives, project logs, expense or activity tables, and calendar exports (.txt, .md, .csv, .tsv, .ics). Start a line with a date to begin a new entry. Write #private in an entry to keep it out of the analysis."
    >
      <form onSubmit={(e) => void addText(e)} className="form">
        <label>
          <span>Upload files</span>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={FILE_TYPES}
            disabled={busy}
            onChange={(e) => void addFiles(e.target.files)}
          />
        </label>
        <label>
          <span>Or write or paste notes</span>
          <textarea
            rows={4}
            value={text}
            maxLength={200_000}
            onChange={(e) => setText(e.target.value)}
            placeholder={'2026-03-30 Tired\nMarch was draining: the reopened bug and support pings every day.'}
          />
        </label>
        <label>
          <span>Date for notes without one</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {error && <ErrorAlert message={error} />}
        <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>
          {busy ? 'Adding…' : 'Add notes'}
        </button>
      </form>
    </ConnectionCard>
  )
}
