import type {
  Activity,
  AppConfig,
  AuthUser,
  BulkPrivacy,
  AiResults,
  ChatTurn,
  Connection,
  Correction,
  DateRange,
  Initiative,
  Link,
  LinkStatus,
  LinkUpdate,
  Metrics,
  ResultKind,
  ShareResult,
  Source,
  SyncResult,
} from './types'

const SESSION_KEY = 'e360.sessionId'

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

type TokenProvider = () => Promise<string | null>

let tokenProvider: TokenProvider = async () => null

export function setTokenProvider(provider: TokenProvider): void {
  tokenProvider = provider
}

export function getStoredSessionId(): string | null {
  return sessionStorage.getItem(SESSION_KEY)
}

function storeSessionId(id: string): void {
  sessionStorage.setItem(SESSION_KEY, id)
}

export function clearStoredSession(): void {
  sessionStorage.removeItem(SESSION_KEY)
}

async function readError(res: Response): Promise<string> {
  try {
    const data: unknown = await res.json()
    if (typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string') {
      return data.error
    }
  } catch {
    /* fall through to the generic message */
  }
  return `Request failed (${res.status})`
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  const sessionId = getStoredSessionId()
  if (sessionId) headers['x-session-id'] = sessionId
  const token = await tokenProvider()
  if (token) headers.Authorization = `Bearer ${token}`

  let payload: string | undefined
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  let res: Response
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload })
  } catch {
    throw new ApiError('Cannot reach the server. Is the backend running?', 0)
  }
  if (!res.ok) throw new ApiError(await readError(res), res.status)
  return (await res.json()) as T
}

const get = <T>(path: string) => request<T>('GET', path)
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body)
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body)

export async function createSession(): Promise<void> {
  const { sessionId } = await post<{ sessionId: string }>('/session')
  storeSessionId(sessionId)
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.'
}

export const api = {
  config: () => get<AppConfig>('/config'),
  setGeminiKey: (apiKey: string) => post<{ geminiConfigured: boolean }>('/config/gemini', { apiKey }),
  signup: (name: string, email: string, password: string) =>
    post<{ token: string; user: AuthUser }>('/auth/signup', { name, email, password }),
  login: (email: string, password: string) =>
    post<{ token: string; user: AuthUser }>('/auth/login', { email, password }),
  demoLogin: () => post<{ token: string; user: AuthUser }>('/auth/demo'),
  authMe: () => get<{ user: AuthUser }>('/auth/me'),
  connections: () => get<Connection[]>('/connections'),
  connectGithub: (profile: string, token: string, range?: DateRange) =>
    post<Connection>('/connect/github', {
      ...(profile ? { profile } : {}),
      ...(token ? { token } : {}),
      ...(range ? { from: range.from, to: range.to } : {}),
    }),
  connectJira: (siteUrl: string, email: string, apiToken: string, range: DateRange) =>
    post<Connection>('/connect/jira', { siteUrl, email, apiToken, from: range.from, to: range.to }),
  connectCalendar: (accessToken: string, range: DateRange) =>
    post<Connection>('/connect/calendar', { accessToken, from: range.from, to: range.to }),
  /** Adds a text file or pasted text. `date` is used for text without a date of its own. */
  importText: (name: string, text: string, date: string) =>
    post<Connection & { range: DateRange }>('/import', { name, text, date }),
  connectSample: () => post<Connection[]>('/connect/sample'),
  disconnect: (source: Source) => request<Connection[]>('DELETE', `/connect/${source}`),
  sync: (range: DateRange) => post<SyncResult>('/sync', range),
  activities: () => get<Activity[]>('/activities'),
  setPrivate: (id: string, isPrivate: boolean) =>
    patch<Activity>(`/activities/${encodeURIComponent(id)}`, { private: isPrivate }),
  bulkPrivacy: (body: BulkPrivacy) => post<{ updated: number }>('/privacy/bulk', body),
  links: () => get<Link[]>('/links'),
  setLinkStatus: (id: string, status: Exclude<LinkStatus, 'manual'>) =>
    patch<LinkUpdate>(`/links/${encodeURIComponent(id)}`, { status }),
  createLink: (from: string, to: string) => post<LinkUpdate>('/links', { from, to }),
  initiatives: () => get<Initiative[]>('/initiatives'),
  metrics: () => get<Metrics>('/metrics'),
  /** The last saved AI result, without generating a new one. */
  savedResult: <K extends ResultKind>(kind: K) => get<{ data: AiResults[K] | null; stale: boolean }>(`/${kind}`),
  generate: <K extends ResultKind>(kind: K) => post<AiResults[K]>(`/${kind}?refresh=1`),
  chatHistory: () => get<ChatTurn[]>('/chat'),
  ask: (question: string) => post<ChatTurn>('/chat', { question }),
  clearChat: () => request<ChatTurn[]>('DELETE', '/chat'),
  corrections: () => get<Correction[]>('/corrections'),
  addCorrection: (claim: string, note: string, evidenceIds: string[]) =>
    post<Correction[]>('/corrections', { claim, note, evidenceIds }),
  removeCorrection: (id: string) => request<Correction[]>('DELETE', `/corrections/${id}`),
  share: () => post<ShareResult>('/share'),
}
