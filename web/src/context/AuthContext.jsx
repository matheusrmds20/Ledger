import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import api, { errMsg } from '@/lib/api'

const AuthContext = createContext(null)
const LOGGED_OUT_KEY = 'ledger:logged-out'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [bootstrapped, setBootstrapped] = useState(false)
  const [loading, setLoading] = useState(false)
  const isAuthed = !!user

  useEffect(() => {
    // No boot: uma sessao valida no servidor repoe o usuario, EXCETO se o
    // utilizador acabou de sair (ex.: reload imediato antes do Set-Cookie de
    // limpeza ser aplicado). O marcador vive em sessionStorage.
    if (sessionStorage.getItem(LOGGED_OUT_KEY) === '1') {
      setUser(null)
      setBootstrapped(true)
      return
    }
    api.get('/auth/me')
      .then((r) => setUser(r.data))
      .catch(() => setUser(null))
      .finally(() => setBootstrapped(true))
  }, [])

  useEffect(() => {
    const h = () => {
      sessionStorage.setItem(LOGGED_OUT_KEY, '1')
      setUser(null)
    }
    window.addEventListener('ledger:unauthorized', h)
    return () => window.removeEventListener('ledger:unauthorized', h)
  }, [])

  const login = useCallback(async ({ email, password }) => {
    setLoading(true)
    try {
      sessionStorage.removeItem(LOGGED_OUT_KEY)
      const form = new URLSearchParams()
      form.append('username', email)
      form.append('password', password)
      await api.post('/auth/login', form, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      })
      const meRes = await api.get('/auth/me')
      setUser(meRes.data)
      return { ok: true }
    } catch (error) {
      return { ok: false, error: errMsg(error) }
    } finally {
      setLoading(false)
    }
  }, [])

  const register = useCallback(async ({ email, password }) => {
    setLoading(true)
    try {
      await api.post('/auth/register', { email, password })
      return await login({ email, password })
    } catch (error) {
      return { ok: false, error: errMsg(error) }
    } finally {
      setLoading(false)
    }
  }, [login])

  const logout = useCallback(async () => {
    // Limpa o estado local SEMPRE, mesmo se o servidor falhar: nunca deixar a UI
    // "logada" por causa de uma request que morreu.
    let ok = true
    try {
      await api.post('/auth/logout')
    } catch (error) {
      ok = false
      // 401/403 aqui significa que a sessao ja nao existia (ou o CSRF expirou).
      // Nesses casos o cookie ja pode ter sido limpo; ainda tentamos limpar abaixo.
      if (error?.response?.status !== 401 && error?.response?.status !== 403) {
        // Falha de rede/servidor: os cookies podem continuar validos no browser.
        // Nao bloqueia a saida, mas fica registado para diagnostico.
        console.warn('logout: falha ao revogar a sessao no servidor', error)
      }
    }
    setUser(null)
    // Impede que um reload imediato reautentique com cookies residuais.
    sessionStorage.setItem(LOGGED_OUT_KEY, '1')
    return { ok }
  }, [])

  if (!bootstrapped) return null

  return (
    <AuthContext.Provider value={{ isAuthed, user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
