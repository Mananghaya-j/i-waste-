import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './authContext.js'
import { checkApiHealth, loginRequest, logoutRequest, registerRequest, restoreSession } from '../services/authApi.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')
  const [apiStatus, setApiStatus] = useState('checking')
  const [sessionError, setSessionError] = useState('')

  const applySession = useCallback((session) => {
    setUser(session?.user || null)
    setStatus(session ? 'authenticated' : 'anonymous')
    setSessionError('')
  }, [])

  useEffect(() => {
    let active = true
    let checking = false
    let backendAvailable = false

    async function checkBackend({ initial = false } = {}) {
      if (checking) return
      checking = true
      try {
        await checkApiHealth()
        if (!active) return
        const recovered = !backendAvailable
        backendAvailable = true
        setApiStatus('available')
        if (initial || recovered) {
          try {
            applySession(await restoreSession())
          } catch {
            if (!active) return
            setStatus('anonymous')
            setSessionError('We couldn’t restore your session. Please try again.')
          }
        }
      } catch {
        if (!active) return
        backendAvailable = false
        setApiStatus('unavailable')
        if (initial) setStatus('anonymous')
      } finally {
        checking = false
      }
    }

    void checkBackend({ initial: true })
    const healthCheckInterval = window.setInterval(() => void checkBackend(), 30000)
    const handleOnline = () => void checkBackend()
    window.addEventListener('online', handleOnline)
    return () => {
      active = false
      window.clearInterval(healthCheckInterval)
      window.removeEventListener('online', handleOnline)
    }
  }, [applySession])

  const login = useCallback(async (credentials) => {
    const session = await loginRequest(credentials)
    if (session?.mfaRequired) return session
    applySession(session)
    return session
  }, [applySession])

  const register = useCallback(async (details) => {
    const result = await registerRequest(details)
    if (result?.verificationRequired || result?.approvalRequired) return result
    const session = await loginRequest({ email: details.email, password: details.password })
    applySession(session)
    return { ...result, session }
  }, [applySession])

  const logout = useCallback(async () => {
    try {
      await logoutRequest()
    } finally {
      applySession(null)
    }
  }, [applySession])

  const updateUser = useCallback((nextUser) => {
    setUser((current) => current ? { ...current, ...nextUser } : current)
  }, [])

  const value = useMemo(() => ({
    user,
    status,
    apiStatus,
    sessionError,
    login,
    register,
    logout,
    updateUser,
  }), [user, status, apiStatus, sessionError, login, register, logout, updateUser])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
