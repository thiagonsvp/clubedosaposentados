import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { expect, test } from 'vitest'
import { postgresDb } from '../supabase/functions/_shared/server/postgres.ts'
import { testDb } from './testdb.ts'

const TABLES = ['match_players', 'matches', 'moves', 'players', 'sessions', 'table_members', 'tables']

test('todas as tabelas têm RLS ligado e nenhuma policy', async () => {
  const { db } = await testDb()
  const rows = await db.query<{ relname: string; relrowsecurity: boolean }>(
    `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'buraco' and c.relkind = 'r' order by 1`)
  expect(rows.map((r) => r.relname)).toEqual(TABLES)
  expect(rows.every((r) => r.relrowsecurity)).toBe(true)
  expect(await db.query(`select 1 from pg_policies where schemaname = 'buraco'`)).toEqual([])
})

test('os dois adaptadores leem e gravam JSON do mesmo jeito e desfazem transações', async () => {
  const { db, pg } = await testDb()
  const server = new PGLiteSocketServer({ db: pg, port: 0, host: '127.0.0.1' })
  await server.start()
  const [host, port] = server.getServerConn().split(':')
  const remote = postgresDb(`postgres://postgres:postgres@${host}:${port}/postgres?sslmode=disable`, { max: 1 })
  try {
    for (const [i, x] of [db, remote].entries()) {
      const id = `00000000-0000-4000-8000-00000000000${i}`
      const state = { nome: 'Zé "aspas"', lista: [1, 2] }
      await x.query('insert into buraco.tables (id, state) values ($1, $2)', [id, state])
      const [row] = await x.query<{ state: unknown; version: number; created_at: Date }>(
        'select state, version, created_at from buraco.tables where id = $1', [id])
      expect(row.state).toEqual(state)
      expect(row.version).toBe(1)
      expect(row.created_at).toBeInstanceOf(Date)
      await expect(x.tx(async (sql) => {
        await sql.query('delete from buraco.tables where id = $1', [id])
        throw new Error('desfaz')
      })).rejects.toThrow('desfaz')
      expect(await x.query('select 1 from buraco.tables where id = $1', [id])).toHaveLength(1)
    }
  } finally {
    await remote.close()
    await server.stop()
  }
})
