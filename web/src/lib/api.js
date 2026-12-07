import axios from 'axios'

// Por omissao usamos caminhos relativos: o Vercel faz o rewrite de /auth,
// /category, /transactions e /report para a API (ver vercel.json). Assim o
// browser ve tudo como um unico site (ledger.matheuslab.xyz), os cookies sao
// first-party e SameSite=lax continua a funcionar — sem depender de
// SameSite=None, que os browsers estao a bloquear.
// VITE_API_URL so deve ser definido para apontar diretamente a API (debug),
// caso em que o cross-site volta a ser um problema.
export const API_URL = import.meta.env.VITE_API_URL || ''

const CSRF_COOKIE = 'csrf_token'

function readCookie(name) {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(name + '='))
    ?.split('=').slice(1).join('=') ?? null
}

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const csrf = readCookie(CSRF_COOKIE)
  if (csrf) config.headers['X-CSRF-Token'] = decodeURIComponent(csrf)
  return config
})

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const s = error.response?.status
    const original = error.config
    const isSessionEndpoint = original?.url?.includes('/auth/login') || original?.url?.includes('/auth/refresh')
    if (s === 401 && !original?._retried && !isSessionEndpoint) {
      original._retried = true
      try {
        await api.post('/auth/refresh')
        return api(original)
      } catch {
        window.dispatchEvent(new CustomEvent('ledger:unauthorized'))
      }
    } else if (s === 401) {
      window.dispatchEvent(new CustomEvent('ledger:unauthorized'))
    }
    if (s === 403 && error.response?.data?.detail === 'csrf') {
      window.dispatchEvent(new CustomEvent('ledger:csrf-failed'))
    }
    return Promise.reject(error)
  },
)

export function errMsg(error) {
  const d = error?.response?.data?.detail
  if (typeof d === 'string') return d
  if (Array.isArray(d)) return d.map((x) => x.msg || x).join(' · ')
  return error?.message || 'Algo deu errado. Tente novamente.'
}

export default api
