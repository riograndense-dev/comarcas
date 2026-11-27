import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { refreshSession, request, setAccessToken, setUnauthorizedHandler } from './api'

const AuthContext = createContext(null)

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [booting, setBooting] = useState(true)

  const logout = useCallback(async () => {
    try {
      await request('/auth/logout', { method: 'POST' })
    } catch {
      /* sessao ja invalida */
    }
    setAccessToken(null)
    setUser(null)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAccessToken(null)
      setUser(null)
    })
    // restaura a sessao pelo cookie HttpOnly de refresh
    ;(async () => {
      try {
        await refreshSession()
        setUser(await request('/auth/me'))
      } catch {
        setUser(null)
      } finally {
        setBooting(false)
      }
    })()
  }, [])

  const login = useCallback(async (usuario, senha) => {
    const tok = await request('/auth/login', { method: 'POST', body: { usuario, senha } })
    setAccessToken(tok.access_token)
    setUser(await request('/auth/me'))
  }, [])

  const value = useMemo(() => ({ user, booting, login, logout }), [user, booting, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
