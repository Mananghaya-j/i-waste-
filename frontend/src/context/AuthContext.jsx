import { useCallback, useMemo, useState } from 'react'
import { AuthContext } from './authContext.js'
import { loginRequest, registerRequest } from '../services/authApi.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState({ id: 'preview-user', fullName: 'Preview User', role: 'ADMIN', email: 'preview@local' })
  const [status, setStatus] = useState('authenticated')
  const [sessionError, setSessionError] = useState('Backend is disconnected. Pages are available in preview mode; data changes are disabled.')

  const applySession = useCallback((session) => {
    setUser(session?.user || null)
    setStatus(session ? 'authenticated' : 'anonymous')
    setSessionError('')
  }, [])

  const login = useCallback(async (credentials) => {
    const session = await loginRequest(credentials)
    applySession(session)
    return session
  }, [applySession])

  const register = useCallback(async (details) => {
    return registerRequest(details)
  }, [])

  const logout = useCallback(async () => {
    setSessionError('Backend is disconnected. The preview session remains active.')
  }, [])

  const updateUser = useCallback((nextUser) => {
    setUser((current) => current ? { ...current, ...nextUser } : current)
  }, [])

  const value = useMemo(() => ({
    user,
    status,
    sessionError,
    login,
    register,
    logout,
    updateUser,
  }), [user, status, sessionError, login, register, logout, updateUser])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
