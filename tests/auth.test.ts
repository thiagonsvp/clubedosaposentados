import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { authenticate, login, register, resetPin } from '../supabase/functions/_shared/server/auth.ts'
import type { Db } from '../supabase/functions/_shared/server/db.ts'
import { testDb } from './testdb.ts'

const env = { groupCode: 'segredo' }
const T0 = new Date('2026-12-21T20:00:00Z')
const later = (minutes: number) => new Date(T0.getTime() + minutes * 60_000)
const code = (p: Promise<unknown>) => p.then(() => null, (e) => e.code)
let db: Db
const reg = (name: string, pin = '1234', groupCode = 'segredo') => register(db, { name, pin, groupCode }, env, T0)

beforeAll(async () => { db = (await testDb()).db })
beforeEach(async () => { await db.query('truncate public.buraco_players cascade') })

describe('cadastro', () => {
  test('validações', async () => {
    expect(await code(reg('Ana', '1234', 'errado'))).toBe('BAD_GROUP_CODE')
    expect(await code(reg('Ana', '123'))).toBe('PIN_TOO_SHORT')
    expect(await code(reg(' A '))).toBe('BAD_NAME')
    expect(await code(reg('x'.repeat(21)))).toBe('BAD_NAME')
  })
  test('variações do mesmo nome são a mesma pessoa', async () => {
    const s = await reg('  Ana  Clara ')
    expect(s.name).toBe('Ana Clara')
    expect(await code(reg('ana clara '))).toBe('NAME_TAKEN')
    expect(await code(reg('ANA CLARA'))).toBe('NAME_TAKEN')
    expect((await login(db, { name: 'ana  clara', pin: '1234' }, T0)).playerId).toBe(s.playerId)
  })
  test('nem senha nem token ficam legíveis no banco', async () => {
    const s = await reg('Ana', 'minhasenha')
    const dump = JSON.stringify([await db.query('select * from public.buraco_players'), await db.query('select * from public.buraco_sessions')])
    expect(dump).not.toContain('minhasenha')
    expect(dump).not.toContain(s.token)
  })
})

describe('entrada', () => {
  test('o token identifica a pessoa', async () => {
    const s = await reg('Ana')
    expect(await authenticate(db, s.token)).toEqual({ playerId: s.playerId, name: 'Ana' })
    expect(await code(authenticate(db, 'x'))).toBe('UNAUTHENTICATED')
  })
  test('nome inexistente e senha errada dão o mesmo erro', async () => {
    await reg('Ana')
    expect(await code(login(db, { name: 'Beto', pin: '1234' }, T0))).toBe('BAD_LOGIN')
    expect(await code(login(db, { name: 'Ana', pin: '9999' }, T0))).toBe('BAD_LOGIN')
  })
  test('cinco erros bloqueiam por 15 minutos', async () => {
    await reg('Ana')
    for (let i = 0; i < 5; i++) expect(await code(login(db, { name: 'Ana', pin: '9999' }, T0))).toBe('BAD_LOGIN')
    expect(await code(login(db, { name: 'Ana', pin: '1234' }, later(14)))).toBe('LOCKED')
    expect(await code(login(db, { name: 'Ana', pin: '9999' }, later(16)))).toBe('BAD_LOGIN')
    expect(await code(login(db, { name: 'Ana', pin: '1234' }, later(16)))).toBeNull()
  })
  test('tentativas ao mesmo tempo não passam do limite', async () => {
    await reg('Ana')
    const pins = [...Array(9).fill('9999'), '1234']
    const codes = await Promise.all(pins.map((pin) => code(login(db, { name: 'Ana', pin }, T0))))
    expect(codes.filter((c) => c === 'BAD_LOGIN')).toHaveLength(5)
    expect(codes.filter((c) => c === 'LOCKED')).toHaveLength(5)
  })
  test('acertar zera a contagem', async () => {
    await reg('Ana')
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 4; i++) await code(login(db, { name: 'Ana', pin: '9999' }, T0))
      expect(await code(login(db, { name: 'Ana', pin: '1234' }, T0))).toBeNull()
    }
  })
  test('redefinir a senha libera o nome e derruba sessões', async () => {
    const s = await reg('Ana')
    for (let i = 0; i < 5; i++) await code(login(db, { name: 'Ana', pin: '9999' }, T0))
    await resetPin(db, 'ANA', '5678')
    expect(await code(authenticate(db, s.token))).toBe('UNAUTHENTICATED')
    expect(await code(login(db, { name: 'Ana', pin: '5678' }, T0))).toBeNull()
    expect(await code(resetPin(db, 'Ninguém', '5678'))).toBe('NOT_FOUND')
  })
})
