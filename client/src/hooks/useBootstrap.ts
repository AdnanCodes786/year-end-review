import { useCallback, useEffect, useState } from 'react'
import { api, clearStoredSession, createSession, errorMessage, getStoredSessionId, setTokenProvider } from '../api'
import {
  clearLocalAuth,
  firebaseEmailSignIn,
  firebaseEmailSignUp,
  firebaseResetPassword,
  friendlyAuthError,
  getIdToken,
  getStoredLocalUser,
  initAuth,
  signInWithGoogle,
  signOutUser,
  storeLocalAuth,
  watchUser,
} from '../auth'
import type { AppConfig } from '../types'

export type BootstrapState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'signin'; message: string | null; info: string | null; firebaseEnabled: boolean }
  | { phase: 'ready'; authEnabled: boolean; userLabel: string | null; userEmail: string | null; geminiConfigured: boolean }

async function ensureSession(): Promise<void> {
  if (getStoredSessionId()) {
    try {
      await api.connections()
      return
    } catch {
      clearStoredSession()
    }
  }
  await createSession()
}

export function useBootstrap() {
  const [state, setState] = useState<BootstrapState>({ phase: 'loading' })
  const [configCache, setConfigCache] = useState<AppConfig | null>(null)
  const [attempt, setAttempt] = useState(0)

  const openWorkspace = useCallback(async (config: AppConfig, userLabel: string | null, userEmail: string | null) => {
    await ensureSession()
    setState({
      phase: 'ready',
      authEnabled: config.authRequired,
      userLabel,
      userEmail,
      geminiConfigured: config.geminiConfigured,
    })
  }, [])

  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | undefined

    const start = async () => {
      setState({ phase: 'loading' })
      setTokenProvider(getIdToken)
      try {
        const config = await api.config()
        if (cancelled) return
        setConfigCache(config)

        if (!config.authRequired) {
          await openWorkspace(config, 'Dev Engineer', null)
          return
        }

        const firebaseEnabled = Boolean(config.firebase)
        if (config.firebase) {
          initAuth(config.firebase)
          unsubscribe = watchUser((user) => {
            if (cancelled) return
            if (user) {
              void openWorkspace(config, user.displayName || user.email || 'Engineer', user.email).catch((e) => {
                if (!cancelled) setState({ phase: 'error', message: errorMessage(e) })
              })
            } else {
              const local = getStoredLocalUser()
              if (local) {
                void api
                  .authMe()
                  .then(({ user: verified }) => openWorkspace(config, verified.name, verified.email))
                  .catch(() => {
                    clearLocalAuth()
                    if (!cancelled) setState({ phase: 'signin', message: null, info: null, firebaseEnabled })
                  })
              } else {
                setState({ phase: 'signin', message: null, info: null, firebaseEnabled })
              }
            }
          })
          return
        }

        const stored = getStoredLocalUser()
        if (stored) {
          try {
            const { user } = await api.authMe()
            if (!cancelled) await openWorkspace(config, user.name, user.email)
            return
          } catch {
            clearLocalAuth()
          }
        }
        if (!cancelled) {
          setState({ phase: 'signin', message: null, info: null, firebaseEnabled: false })
        }
      } catch (e) {
        if (!cancelled) setState({ phase: 'error', message: errorMessage(e) })
      }
    }

    void start()
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [attempt, openWorkspace])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])

  const failSignin = useCallback((err: unknown, firebaseEnabled: boolean) => {
    setState({ phase: 'signin', message: friendlyAuthError(err), info: null, firebaseEnabled })
  }, [])

  const signInGoogle = useCallback(async () => {
    const firebaseEnabled = Boolean(configCache?.firebase)
    if (!firebaseEnabled) {
      setState({
        phase: 'signin',
        message: null,
        info: 'Google OAuth popup is ready once FIREBASE_WEB_CONFIG is set in server/.env. For now, sign up with email/password or click Demo Engineer below.',
        firebaseEnabled: false,
      })
      return
    }
    try {
      await signInWithGoogle()
    } catch (e) {
      failSignin(e, true)
    }
  }, [configCache, failSignin])

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      if (!configCache) return
      const firebaseEnabled = Boolean(configCache.firebase)
      try {
        if (firebaseEnabled) {
          await firebaseEmailSignIn(email, password)
          return
        }
        const { token, user } = await api.login(email, password)
        storeLocalAuth(token, user)
        await openWorkspace(configCache, user.name, user.email)
      } catch (e) {
        failSignin(e, firebaseEnabled)
      }
    },
    [configCache, failSignin, openWorkspace],
  )

  const signUpEmail = useCallback(
    async (name: string, email: string, password: string) => {
      if (!configCache) return
      const firebaseEnabled = Boolean(configCache.firebase)
      try {
        if (firebaseEnabled) {
          await firebaseEmailSignUp(name, email, password)
          return
        }
        const { token, user } = await api.signup(name, email, password)
        storeLocalAuth(token, user)
        await openWorkspace(configCache, user.name, user.email)
      } catch (e) {
        failSignin(e, firebaseEnabled)
      }
    },
    [configCache, failSignin, openWorkspace],
  )

  const signInDemo = useCallback(async () => {
    if (!configCache) return
    const firebaseEnabled = Boolean(configCache.firebase)
    try {
      const { token, user } = await api.demoLogin()
      storeLocalAuth(token, user)
      await openWorkspace(configCache, user.name, user.email)
    } catch (e) {
      failSignin(e, firebaseEnabled)
    }
  }, [configCache, failSignin, openWorkspace])

  const resetPassword = useCallback(
    async (email: string) => {
      const firebaseEnabled = Boolean(configCache?.firebase)
      if (!firebaseEnabled) {
        setState({
          phase: 'signin',
          message: null,
          info: 'Password reset by email needs Firebase, which is not set up on this server.',
          firebaseEnabled: false,
        })
        return
      }
      try {
        await firebaseResetPassword(email)
        setState({
          phase: 'signin',
          message: null,
          info: `Password reset email sent to ${email}.`,
          firebaseEnabled: true,
        })
      } catch (e) {
        failSignin(e, true)
      }
    },
    [configCache, failSignin],
  )

  const signOut = useCallback(async () => {
    await signOutUser()
    setState({
      phase: 'signin',
      message: null,
      info: null,
      firebaseEnabled: Boolean(configCache?.firebase),
    })
  }, [configCache])

  return { state, retry, signInGoogle, signInEmail, signUpEmail, signInDemo, resetPassword, signOut }
}
