import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { postgresDb } from '../supabase/functions/_shared/server/postgres.ts'
import { testDb } from './testdb.ts'

const TABLES = ['match_players', 'matches', 'moves', 'players', 'sessions', 'table_members', 'tables'].map((t) => `buraco_${t}`)

test('num Supabase, as chaves da API não leem nada e o que já existia não muda', async () => {
  const pg = await PGlite.create()
  // Como o Supabase entrega o banco: papéis da API com acesso automático a tudo que nasce em public.
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create role supabase_admin superuser;
    grant usage on schema public to anon, authenticated, service_role;
    set role supabase_admin;
    alter default privileges in schema public grant all on tables to postgres, anon, authenticated, service_role;
    create table public.players (id int); insert into public.players values (7);`)
  await pg.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'))
  await pg.exec('reset role')

  const { rows } = await pg.query<{ tablename: string; tableowner: string; rowsecurity: boolean }>(
    "select tablename, tableowner, rowsecurity from pg_tables where schemaname = 'public' and tablename like 'buraco%' order by 1")
  expect(rows).toEqual(TABLES.map((tablename) => ({ tablename, tableowner: 'postgres', rowsecurity: true })))
  expect((await pg.query('select 1 from pg_policies')).rows).toEqual([])
  for (const role of ['anon', 'authenticated', 'service_role']) {
    await pg.exec(`set role ${role}`)
    expect((await pg.query('select id from public.players')).rows).toEqual([{ id: 7 }])
    for (const t of TABLES) await expect(pg.query(`select 1 from public.${t}`)).rejects.toThrow(/permission denied/)
    await pg.exec('reset role')
  }
  const names = (await pg.query<{ relname: string }>(
    "select relname from pg_class where relnamespace = 'public'::regnamespace and relname <> 'players'")).rows
  expect(names.filter((n) => !n.relname.startsWith('buraco_'))).toEqual([])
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
      await x.query('insert into public.buraco_tables (id, state) values ($1, $2)', [id, state])
      const [row] = await x.query<{ state: unknown; version: number; created_at: Date }>(
        'select state, version, created_at from public.buraco_tables where id = $1', [id])
      expect(row.state).toEqual(state)
      expect(row.version).toBe(1)
      expect(row.created_at).toBeInstanceOf(Date)
      await expect(x.tx(async (sql) => {
        await sql.query('delete from public.buraco_tables where id = $1', [id])
        throw new Error('desfaz')
      })).rejects.toThrow('desfaz')
      expect(await x.query('select 1 from public.buraco_tables where id = $1', [id])).toHaveLength(1)
    }
  } finally {
    await remote.close()
    await server.stop()
  }
})
