import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { call } from './api.ts'
import { createTableSync } from './tableSync.ts'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
let client: SupabaseClient | null = null
const realtime = () => (url && key ? (client ??= createClient(url, key, { auth: { persistSession: false } })) : null)

export function useTable(tableId: string) {
  const sync = useMemo(() => createTableSync(tableId, call), [tableId])
  const state = useSyncExternalStore(sync.subscribe, sync.get)

  useEffect(() => {
    const refresh = () => void sync.refresh()
    const onVisible = () => { if (!document.hidden) refresh() }
    refresh()
    const rt = realtime()
    // O aviso traz só o número da versão. A busca periódica cobre avisos perdidos e marca presença.
    const channel = rt?.channel(`mesa:${tableId}`)
      .on('broadcast', { event: 'versao' }, refresh)
      .subscribe((status) => { if (status === 'SUBSCRIBED') refresh() })
    const timer = setInterval(refresh, rt ? 10_000 : 2_000)
    const botTimer = setInterval(() => {
      const view = sync.get().view
      if (!document.hidden && view?.botReadyAt != null && sync.botIsDue()) void sync.stepBot()
    }, 400)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', refresh)
    return () => {
      clearInterval(timer)
      clearInterval(botTimer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', refresh)
      if (channel) void rt?.removeChannel(channel)
    }
  }, [sync, tableId])

  return { ...state, send: sync.send, clearError: sync.clearError, rejoin: sync.rejoin }
}

export type TableHook = ReturnType<typeof useTable>
