import type { Session as ServerSession } from '../supabase/functions/_shared/server/auth.ts'

export class ApiClientError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** Endereço público da função do jogo. Não é segredo: todo navegador que joga o recebe. */
const PUBLISHED = 'https://supabase.vps7584.panel.icontainer.run/functions/v1/buraco'

export type Call = <T>(op: string, body?: object) => Promise<T>
export type Session = ServerSession & { groupCode: string }

export function createCall(
  request: (url: string, init?: RequestInit) => Promise<Response>, getToken: () => string | null, onExpired: () => void,
): Call {
  const url = import.meta.env?.VITE_API_URL || (import.meta.env?.PROD ? PUBLISHED : 'http://localhost:8787/api')
  return async <T>(op: string, body: object = {}) => {
    const token = getToken()
    let json: { ok: true; data: T } | { ok: false; error: { code: string; message: string } }
    try {
      const res = await request(url, {
        method: 'POST',
        body: JSON.stringify({ op, ...body }),
        headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
        signal: AbortSignal.timeout(15_000),
      })
      json = await res.json()
    } catch {
      throw new ApiClientError('NETWORK', 'Sem conexão com o jogo. Confira a internet e tente de novo.')
    }
    if (json.ok) return json.data
    const { code, message } = json.error ?? { code: 'NETWORK', message: 'O jogo não respondeu. Tente de novo.' }
    if (code === 'UNAUTHENTICATED') onExpired()
    throw new ApiClientError(code, message)
  }
}

const KEY = 'buraco.sessao'
const listeners = new Set<() => void>()
let cached: Session | null | undefined

export function getSession(): Session | null {
  if (cached === undefined) {
    try {
      cached = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null
    } catch {
      cached = null
    }
  }
  return cached
}
export function setSession(session: Session | null): void {
  cached = session
  if (session) localStorage.setItem(KEY, JSON.stringify(session))
  else localStorage.removeItem(KEY)
  listeners.forEach((fn) => fn())
}
export function onSessionChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export const call = createCall((url, init) => fetch(url, init), () => getSession()?.token ?? null, () => setSession(null))
