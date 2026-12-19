import type { Activity, ActivityKind, Confidence, DateRange, Source } from './types'

export const SOURCE_LABEL: Record<Source, string> = {
  github: 'GitHub',
  jira: 'Jira',
  calendar: 'Calendar',
}

export const KIND_LABEL: Record<ActivityKind, string> = {
  pr: 'Pull request',
  commit: 'Commit',
  review: 'Review',
  issue: 'Issue',
  ticket: 'Ticket',
  meeting: 'Meeting',
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  thin: 'Thin evidence',
}

const dateFormat = new Intl.DateTimeFormat('en', { year: 'numeric', month: 'short', day: 'numeric' })
const monthFormat = new Intl.DateTimeFormat('en', { month: 'short' })
const numberFormat = new Intl.NumberFormat('en')

export function formatDate(iso: string): string {
  // A bare "YYYY-MM-DD" parses as UTC, which can show the previous day; read it as local time.
  const date = new Date(iso.length === 10 ? `${iso}T00:00` : iso)
  return Number.isNaN(date.getTime()) ? iso : dateFormat.format(date)
}

export function formatDateRange(startIso: string, endIso: string): string {
  const start = formatDate(startIso)
  const end = formatDate(endIso)
  return start === end ? start : `${start} – ${end}`
}

export function formatNumber(value: number): string {
  return numberFormat.format(value)
}

/** Converts "2025-03" to "Mar". */
export function formatMonth(month: string): string {
  const [year, m] = month.split('-').map(Number)
  if (!year || !m) return month
  return monthFormat.format(new Date(year, m - 1, 1))
}

export function toDateInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function yearRange(year: number): DateRange {
  return { from: `${year}-01-01`, to: `${year}-12-31` }
}

export function currentYear(): number {
  return new Date().getFullYear()
}

export function metaString(activity: Activity, key: string): string | null {
  const value = activity.meta[key]
  return typeof value === 'string' && value ? value : null
}

/** The repository an activity belongs to, used for bulk privacy. */
export function repoOf(activity: Activity): string | null {
  return activity.source === 'github' ? metaString(activity, 'repo') : null
}

/**
 * Drops the server's note that only calendar metadata is read. The app also reads the start of
 * each event description, and the Calendar section on the Integrations screen says so.
 */
export function usefulWarnings(warnings: string[]): string[] {
  return warnings.filter((w) => !w.startsWith('Calendar: only meeting metadata'))
}

export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
