/** Parâmetros JSON vão como objeto; os dois drivers cuidam da conversão. */
export interface Sql {
  query<T>(text: string, params?: unknown[]): Promise<T[]>
}

export interface Db extends Sql {
  tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T>
}

interface PgliteQuery {
  query(text: string, params?: unknown[]): Promise<{ rows: unknown[] }>
}
interface PgliteLike extends PgliteQuery {
  transaction<T>(fn: (tx: PgliteQuery) => Promise<T>): Promise<T>
}

/** Postgres embutido, para testes e desenvolvimento. */
export function pgliteDb(pg: PgliteLike): Db {
  const wrap = (q: PgliteQuery): Sql => ({
    query: async <T>(text: string, params?: unknown[]) => (await q.query(text, params)).rows as T[],
  })
  return { ...wrap(pg), tx: (fn) => pg.transaction((tx) => fn(wrap(tx))) as never }
}
