import postgres from 'postgres'
import type { Db, Sql } from './db.ts'

/** `prepare: false` por causa do pooler de transações do Supabase. */
export function postgresDb(url: string, options: { max?: number } = {}): Db & { close(): Promise<void> } {
  const sql = postgres(url, { prepare: false, max: 3, ...options })
  const wrap = (s: { unsafe: typeof sql.unsafe }): Sql => ({
    query: async <T>(text: string, params: unknown[] = []) => [...(await s.unsafe(text, params as never[]))] as T[],
  })
  return {
    ...wrap(sql),
    tx: (fn) => sql.begin((s) => fn(wrap(s))) as never,
    close: () => sql.end(),
  }
}
