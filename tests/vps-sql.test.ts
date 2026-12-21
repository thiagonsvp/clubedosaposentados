import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { testDb } from './testdb.ts'

const TABLES = ['match_players', 'matches', 'moves', 'players', 'sessions', 'table_members', 'tables']
let vps: PGlite
let cloud: PGlite

beforeAll(async () => {
  vps = await PGlite.create()
  await vps.exec(readFileSync('deploy/vps.sql', 'utf8'))
  cloud = (await testDb()).pg
}, 90_000)

const structure = async (pg: PGlite) => ({
  columns: (await pg.query(`select table_name, column_name, data_type, is_nullable, column_default, is_identity
    from information_schema.columns where table_schema = 'buraco' order by 1, 2`)).rows,
  constraints: (await pg.query(`select conrelid::regclass::text t, pg_get_constraintdef(oid) d
    from pg_constraint where connamespace = 'buraco'::regnamespace order by 1, 2`)).rows,
  indexes: (await pg.query(`select indexdef from pg_indexes where schemaname = 'buraco' order by 1`)).rows,
})

describe('SQL da VPS', () => {
  test('cria a mesma estrutura da migração', async () => {
    const got = await structure(vps)
    expect(got.columns.length).toBeGreaterThan(20)
    expect(got).toEqual(await structure(cloud))
  })
  test('buraco_app usa todas as tabelas, mas não mexe na estrutura', async () => {
    await vps.exec('set role buraco_app')
    await vps.query(`insert into buraco.players (name, name_key, pin_hash) values ('Ana', 'ana', 'x')`)
    expect((await vps.query('select name from buraco.players')).rows).toEqual([{ name: 'Ana' }])
    for (const t of TABLES) await vps.query(`select * from buraco.${t}`)
    await expect(vps.exec('drop table buraco.moves')).rejects.toThrow(/must be owner/)
    await expect(vps.exec('create table buraco.x (a int)')).rejects.toThrow(/permission denied/)
    await vps.exec('reset role')
  })
  test('outro usuário não lê nada, e rodar de novo não estraga os dados', async () => {
    await vps.exec('create role curioso; set role curioso')
    await expect(vps.query('select * from buraco.players')).rejects.toThrow(/permission denied/)
    await vps.exec('reset role')
    await expect(vps.exec(readFileSync('deploy/vps.sql', 'utf8'))).rejects.toThrow(/already exists/)
    await vps.exec('rollback')
    expect((await vps.query('select name from buraco.players')).rows).toHaveLength(1)
  })
})
