import type { TableView } from '../supabase/functions/_shared/server/store.ts'
import type { TableCommand } from '../supabase/functions/_shared/table/table.ts'
import { ApiClientError, type Call } from './api.ts'

/** O nome de quem entra vem da sessão, no servidor. */
export type ClientCommand = Exclude<TableCommand, { type: 'join' }> | { type: 'join' }

export interface SyncState {
  view: TableView | null
  error: string | null
  busy: boolean
}

export function createTableSync(tableId: string, call: Call) {
  let state: SyncState = { view: null, error: null, busy: false }
  let left = false
  const listeners = new Set<() => void>()

  function set(patch: Partial<SyncState>) {
    state = { ...state, ...patch }
    listeners.forEach((fn) => fn())
  }
  /** Uma resposta atrasada nunca faz a tela voltar no tempo. */
  function accept(view: TableView | null) {
    if (view && view.version >= (state.view?.version ?? 0)) set({ view })
  }

  async function command(cmd: ClientCommand) {
    const body = { tableId, version: state.view?.version ?? 0, requestId: crypto.randomUUID(), cmd }
    try {
      return await call<TableView | null>('command', body)
    } catch (e) {
      // O pedido pode ter chegado: repetir com o mesmo id não joga duas vezes.
      if ((e as ApiClientError).code !== 'NETWORK') throw e
      return await call<TableView | null>('command', body)
    }
  }

  async function refresh(): Promise<void> {
    if (left) return
    try {
      accept(await call<TableView>('view', { tableId }))
    } catch (e) {
      const { code, message } = e as ApiClientError
      if (code === 'NOT_MEMBER' && !left) {
        try {
          accept(await command({ type: 'join' }))
        } catch (e2) {
          set({ error: (e2 as Error).message })
        }
      } else if (!state.view || code !== 'NETWORK') {
        set({ error: message })
      }
    }
  }

  return {
    get: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    refresh,
    clearError: () => set({ error: null }),
    /** Devolve se a jogada valeu. */
    async send(cmd: ClientCommand): Promise<boolean> {
      if (state.busy) return false
      set({ busy: true, error: null })
      try {
        const view = await command(cmd)
        if (cmd.type === 'leave') left = true
        accept(view)
        return true
      } catch (e) {
        const { code, message } = e as ApiClientError
        if (code === 'STALE_VERSION') await refresh()
        set({ error: message })
        return false
      } finally {
        set({ busy: false })
      }
    },
  }
}
