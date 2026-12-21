import postgres from 'postgres'
import type { Db, Sql } from './db.ts'

/** `prepare: false` e `max_pipeline: 1` por causa do pooler de transações do Supabase. */
export function postgresDb(url: string, options: { max?: number } = {}): Db & { close(): Promise<void> } {
  const sql = postgres(url, { prepare: false, max: 3, max_pipeline: 1, idle_timeout: 20, ...options })
  const wrap = (s: { unsafe: typeof sql.unsafe }): Sql => ({
    query: async <T>(text: string, params: unknown[] = []) => [...(await s.unsafe(text, params as never[]))] as T[],
  })
  return {
    ...wrap(sql),
    tx: (fn) => sql.begin((s) => fn(wrap(s))) as never,
    close: () => sql.end(),
  }
}
