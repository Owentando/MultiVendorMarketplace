import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import api from '../services/api.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('mandi_token')))

  // Restore the session on page load.
  useEffect(() => {
    if (!localStorage.getItem('mandi_token')) return
    api
      .get('/auth/me')
      .then((res) => setUser(res.data.user))
      .catch(() => localStorage.removeItem('mandi_token'))
      .finally(() => setLoading(false))
  }, [])

  const startSession = useCallback(async (request) => {
    const res = await request
    localStorage.setItem('mandi_token', res.data.token)
    // Reload from /me so vendor approval status is included.
    const me = await api.get('/auth/me')
    setUser(me.data.user)
    return me.data.user
  }, [])

  const login = useCallback((email, password) => startSession(api.post('/auth/login', { email, password })), [startSession])
  const register = useCallback((payload) => startSession(api.post('/auth/register', payload)), [startSession])

  const logout = useCallback(() => {
    localStorage.removeItem('mandi_token')
    setUser(null)
  }, [])

  const refresh = useCallback(async () => {
    const me = await api.get('/auth/me')
    setUser(me.data.user)
  }, [])

  const value = useMemo(() => ({ user, loading, login, register, logout, refresh }), [user, loading, login, register, logout, refresh])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)
