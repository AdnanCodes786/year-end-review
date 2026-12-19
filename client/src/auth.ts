import { getApps, initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth'
import { clearStoredSession } from './api'

const LOCAL_TOKEN_KEY = 'e360.authToken'
const LOCAL_USER_KEY = 'e360.authUser'

let auth: Auth | null = null

export interface StoredLocalUser {
  uid: string
  name: string
  email: string
}

export function isFirebaseReady(): boolean {
  return auth !== null
}

export function initAuth(config: Record<string, string>): void {
  const existing = getApps()[0]
  const app = existing ?? initializeApp(config)
  auth = getAuth(app)
}

export function watchUser(listener: (user: User | null) => void): () => void {
  if (!auth) throw new Error('Firebase Auth is not initialised')
  return onAuthStateChanged(auth, listener)
}

export function friendlyAuthError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : ''
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.'
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.'
    case 'auth/weak-password':
      return 'Choose a stronger password (at least 8 characters).'
    case 'auth/invalid-email':
      return 'Enter a valid email address.'
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before finishing.'
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.'
    default:
      return err instanceof Error ? err.message : 'Authentication failed.'
  }
}

export async function signInWithGoogle(): Promise<void> {
  if (!auth) throw new Error('Google sign-in requires Firebase Web Config in server/.env.')
  await signInWithPopup(auth, new GoogleAuthProvider())
}

export async function firebaseEmailSignIn(email: string, password: string): Promise<void> {
  if (!auth) throw new Error('Firebase Auth is not initialised')
  await signInWithEmailAndPassword(auth, email, password)
}

export async function firebaseEmailSignUp(name: string, email: string, password: string): Promise<void> {
  if (!auth) throw new Error('Firebase Auth is not initialised')
  const cred = await createUserWithEmailAndPassword(auth, email, password)
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim() })
  }
}

export async function firebaseResetPassword(email: string): Promise<void> {
  if (!auth) throw new Error('Firebase Auth is not initialised')
  await sendPasswordResetEmail(auth, email)
}

/** Requests a short-lived Google OAuth access token with read-only Calendar scope for Google Meet events. */
export async function requestGoogleCalendarToken(): Promise<string> {
  if (!auth) {
    throw new Error('Firebase Google OAuth is not configured on this server. Paste a calendar.readonly OAuth access token below instead.')
  }
  const provider = new GoogleAuthProvider()
  provider.addScope('https://www.googleapis.com/auth/calendar.readonly')
  provider.setCustomParameters({ prompt: 'consent' })
  const result = auth.currentUser
    ? await reauthenticateWithPopup(auth.currentUser, provider)
    : await signInWithPopup(auth, provider)
  const credential = GoogleAuthProvider.credentialFromResult(result)
  if (!credential?.accessToken) {
    throw new Error('Google did not return a Calendar access token. Make sure Calendar read permission was checked.')
  }
  return credential.accessToken
}

export function storeLocalAuth(token: string, user: StoredLocalUser): void {
  sessionStorage.setItem(LOCAL_TOKEN_KEY, token)
  sessionStorage.setItem(LOCAL_USER_KEY, JSON.stringify(user))
}

export function getStoredLocalUser(): StoredLocalUser | null {
  const raw = sessionStorage.getItem(LOCAL_USER_KEY)
  const token = sessionStorage.getItem(LOCAL_TOKEN_KEY)
  if (!raw || !token) return null
  try {
    return JSON.parse(raw) as StoredLocalUser
  } catch {
    return null
  }
}

export function clearLocalAuth(): void {
  sessionStorage.removeItem(LOCAL_TOKEN_KEY)
  sessionStorage.removeItem(LOCAL_USER_KEY)
}

export async function signOutUser(): Promise<void> {
  clearLocalAuth()
  clearStoredSession()
  if (auth) await signOut(auth)
}

export async function getIdToken(): Promise<string | null> {
  if (auth?.currentUser) return auth.currentUser.getIdToken()
  return sessionStorage.getItem(LOCAL_TOKEN_KEY)
}
