import type { TableView } from '../supabase/functions/_shared/server/store.ts'
import type { TableCommand } from '../supabase/functions/_shared/table/table.ts'
import { ApiClientError, type Call } from './api.ts'

/** O nome de quem entra vem da sessão, no servidor. */
export type ClientCommand = Exclude<TableCommand, { type: 'join' }> | { type: 'join' }

export interface SyncState {
  view: TableView | null
  error: string | null
  busy: boolean
  /** Saiu da mesa, aqui ou em outro aparelho. */
  gone: boolean
}

export function createTableSync(tableId: string, call: Call) {
  let state: SyncState = { view: null, error: null, busy: false, gone: false }
  let steppingBot = false
  let localBotDue = Infinity
  /** De onde veio o erro na tela: os de busca somem quando a busca volta; os de jogada, quando a mesa muda. */
  let errorFrom: 'refresh' | 'command' = 'refresh'
  const listeners = new Set<() => void>()

  function set(patch: Partial<SyncState>) {
    state = { ...state, ...patch }
    listeners.forEach((fn) => fn())
  }
  /** Uma resposta atrasada nunca faz a tela voltar no tempo. */
  function accept(view: TableView | null) {
    if (!view || view.version < (state.view?.version ?? 0)) return
    localBotDue = view.botReadyAt == null ? Infinity
      : performance.now() + Math.max(0, view.botReadyAt - view.serverNow)
    const settled = errorFrom === 'refresh' || view.version > (state.view?.version ?? 0)
    set({ view, ...(settled && { error: null }) })
  }
  function fail(from: typeof errorFrom, error: string) {
    errorFrom = from
    set({ error })
  }
  async function enter() {
    try {
      accept(await command({ type: 'join' }))
    } catch (e) {
      fail('refresh', (e as Error).message)
    }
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
    if (state.gone) return
    try {
      accept(await call<TableView>('view', { tableId }))
    } catch (e) {
      const { code, message } = e as ApiClientError
      if (code === 'NOT_MEMBER') {
        // Quem chega pelo convite entra sozinho; quem já estava e saiu, só se pedir.
        if (state.view) set({ gone: true })
        else await enter()
      } else if (!state.view || code !== 'NETWORK') {
        fail('refresh', message)
      }
    }
  }

  return {
    get: () => state,
    botIsDue: () => performance.now() >= localBotDue,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    refresh,
    async stepBot(): Promise<void> {
      if (steppingBot || state.gone || state.view?.botReadyAt == null) return
      steppingBot = true
      try {
        accept(await command({ type: 'bot_step' }))
      } catch (e) {
        // Outra tela pode ter adiantado a mesa; o próximo aviso ou intervalo atualiza a visão.
        if ((e as ApiClientError).code === 'STALE_VERSION') await refresh()
      } finally {
        steppingBot = false
      }
    },
    async rejoin() {
      set({ gone: false, error: null })
      await enter()
    },
    clearError: () => set({ error: null }),
    /** Devolve se a jogada valeu. */
    async send(cmd: ClientCommand): Promise<boolean> {
      if (state.busy) return false
      set({ busy: true, error: null })
      try {
        const view = await command(cmd)
        if (cmd.type === 'leave') set({ gone: true })
        accept(view)
        return true
      } catch (e) {
        const { code, message } = e as ApiClientError
        if (code === 'STALE_VERSION') {
          await refresh()
          // Outra pessoa já tocou em "Próxima rodada": era isso que se queria.
          if (cmd.type === 'play' && cmd.action.type === 'next_round') return true
        }
        fail('command', message)
        return false
      } finally {
        set({ busy: false })
      }
    },
  }
}
