import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { clearSession, refreshSession, request, setSession, setUnauthorizedHandler } from './api'

const AuthContext = createContext(null)

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [booting, setBooting] = useState(true)

  const logout = useCallback(async () => {
    try {
      // revoga o refresh token (cookie HttpOnly) no servidor
      await request('/auth/logout', { method: 'POST' })
    } catch {
      /* sessao ja invalida */
    }
    clearSession() // avisa as outras abas
    setUser(null)
  }, [])

  useEffect(() => {
    // refresh rejeitado (401), logout em outra aba ou 401 persistente
    setUnauthorizedHandler(() => setUser(null))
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
    setSession(tok) // TokenResponse: access_token + expires_in
    setUser(await request('/auth/me'))
  }, [])

  const value = useMemo(() => ({ user, booting, login, logout }), [user, booting, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
