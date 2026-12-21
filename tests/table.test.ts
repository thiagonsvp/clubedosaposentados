import { describe, expect, test } from 'vitest'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import {
  applyTable, type Ctx, effectiveOwner, newTable, type Presence, type TableCommand, type TableState,
} from '../supabase/functions/_shared/table/table.ts'
import { c, cs, seeded } from './helpers.ts'

const NOW = 10_000_000
const MIN = 60_000
const rnd = seeded(9)
const online = (since = 0): Presence => ({ online: true, connectedSince: since, lastSeen: NOW })
const away = (minutes: number): Presence => ({ online: false, connectedSince: 0, lastSeen: NOW - minutes * MIN })
const ctx = (over: Record<string, Presence> = {}): Ctx => ({
  now: NOW, rnd,
  presence: new Map(Object.entries({ a: online(1), b: online(2), c: online(3), d: online(4), e: online(5), f: online(6), ...over })),
})
function run(t: TableState, actor: string, cmd: TableCommand, x = ctx()) {
  const r = applyTable(t, actor, cmd, x)
  if (!r.ok) throw new Error(r.error)
  return r
}
const err = (t: TableState, actor: string, cmd: TableCommand, x = ctx()) => {
  const r = applyTable(t, actor, cmd, x)
  return r.ok ? null : r.error
}
const withPlayers = (ids: string) =>
  [...ids].slice(1).reduce((t, id) => run(t, id, { type: 'join', name: id.toUpperCase() }).table, newTable('a', 'A'))
const started = (ids = 'abcd') => run(withPlayers(ids), 'a', { type: 'start' }).table

/** Dono 'a' (assento 0) a um descarte de vencer a partida. */
function aboutToWin(ids: string): TableState {
  const t = started(ids)
  const m = t.match!
  const clean = buildMeld('x', cs('AC 2C 3C 4C 5C 6C 7C')) as Meld
  return {
    ...t,
    match: {
      ...m, scores: [2900, 0],
      round: { ...m.round, turn: 0, phase: 'play', mortos: [], mortosTaken: [1, 1], melds: [[clean], []], hands: [cs('9S'), [], [], []] },
    },
  }
}
const WIN: TableCommand = { type: 'play', action: { type: 'discard', card: c('9S') } }

describe('entrar', () => {
  test('ocupa assentos livres e depois a fila', () => {
    const t = withPlayers('abcde')
    expect([t.seats, t.queue, t.members.e]).toEqual([['a', 'b', 'c', 'd'], ['e'], 'E'])
  })
  test('repetido não duplica', () => {
    const t = withPlayers('ab')
    expect(run(t, 'b', { type: 'join', name: 'B' }).table).toEqual(t)
  })
  test('lugar que vaga é de quem já esperava, não de quem acabou de chegar', () => {
    const t = run(withPlayers('abcdef'), 'b', { type: 'leave' }, ctx({ e: away(1) })).table
    expect([t.seats, t.queue]).toEqual([['a', 'f', 'c', 'd'], ['e']])
    const open = run(withPlayers('abcde'), 'a', { type: 'arrange', seats: ['a', null, 'c', 'd'] }).table
    expect(run(open, 'f', { type: 'join', name: 'F' }).table).toMatchObject({ seats: ['a', null, 'c', 'd'], queue: ['e', 'b', 'f'] })
  })
  test('no meio da partida vai para a fila', () => {
    const t = run(started(), 'e', { type: 'join', name: 'E' }).table
    expect([t.queue, t.phase]).toEqual([['e'], 'playing'])
  })
  test('quem não entrou não comanda', () => expect(err(withPlayers('ab'), 'z', { type: 'leave' })).toBe('NOT_MEMBER'))
})

describe('sala', () => {
  test('iniciar exige dono e quatro presentes', () => {
    expect(err(withPlayers('abc'), 'a', { type: 'start' })).toBe('SEATS_NOT_READY')
    expect(err(withPlayers('abcd'), 'b', { type: 'start' })).toBe('NOT_OWNER')
    expect(err(withPlayers('abcd'), 'a', { type: 'start' }, ctx({ d: away(1) }))).toBe('SEATS_NOT_READY')
    expect(started()).toMatchObject({ phase: 'playing', match: { status: 'playing' } })
    expect(err(started(), 'a', { type: 'start' })).toBe('MATCH_RUNNING')
  })
  test('arrumar duplas', () => {
    const t = withPlayers('abcde')
    const r = run(t, 'a', { type: 'arrange', seats: ['a', 'e', 'c', 'b'] }).table
    expect([r.seats, r.queue]).toEqual([['a', 'e', 'c', 'b'], ['d']])
    expect(run(t, 'a', { type: 'arrange', seats: ['a', null, 'c', 'b'] }).table.queue).toEqual(['e', 'd'])
    expect(err(t, 'a', { type: 'arrange', seats: ['a', 'a', 'c', 'b'] })).toBe('BAD_SEATS')
    expect(err(t, 'a', { type: 'arrange', seats: ['a', 'z', 'c', 'b'] })).toBe('BAD_SEATS')
    expect(err(t, 'a', { type: 'arrange', seats: ['a', 'b', 'c'] })).toBe('BAD_SEATS')
    expect(err(t, 'b', { type: 'arrange', seats: ['a', 'e', 'c', 'b'] })).toBe('NOT_OWNER')
    expect(err(started(), 'a', { type: 'arrange', seats: ['a', 'b', 'c', 'd'] })).toBe('MATCH_RUNNING')
  })
  test('sortear mantém as mesmas pessoas sentadas', () => {
    const t = run(withPlayers('abcde'), 'a', { type: 'shuffle' }).table
    expect([[...t.seats].sort(), t.queue]).toEqual([['a', 'b', 'c', 'd'], ['e']])
    expect(err(t, 'b', { type: 'shuffle' })).toBe('NOT_OWNER')
  })
  test('chamar o próximo da fila', () => {
    const t = withPlayers('abcdef')
    const r = run(t, 'a', { type: 'replace', seat: 1 }, ctx({ e: away(1) })).table
    expect([r.seats, r.queue]).toEqual([['a', 'f', 'c', 'd'], ['e', 'b']])
    expect(err(withPlayers('abcd'), 'a', { type: 'replace', seat: 1 })).toBe('NOBODY_WAITING')
    expect(err(t, 'b', { type: 'replace', seat: 1 })).toBe('NOT_OWNER')
  })
})

describe('sair', () => {
  test('jogando não pode, assistindo pode', () => {
    const t = started('abcde')
    expect(err(t, 'b', { type: 'leave' })).toBe('MATCH_RUNNING')
    const r = run(t, 'e', { type: 'leave' }).table
    expect([r.queue, r.members.e]).toEqual([[], undefined])
  })
  test('o dono que sai passa a função a quem está há mais tempo conectado', () => {
    const r = run(withPlayers('abcd'), 'a', { type: 'leave' }, ctx({ b: online(50), c: online(20), d: away(1) })).table
    expect([r.ownerId, r.seats]).toEqual(['c', [null, 'b', 'c', 'd']])
  })
})

describe('encerrar sem contar', () => {
  test('dono sempre pode; volta à sala com a fila', () => {
    const r = run(started('abcde'), 'a', { type: 'annul' })
    expect(r.ended).toBe('annulled')
    expect(r.table).toMatchObject({ phase: 'lobby', match: null, lastResult: null, queue: ['e'], seats: ['a', 'b', 'c', 'd'] })
  })
  test('sentado só com o dono ausente há mais de 5 minutos; espectador nunca', () => {
    const t = started('abcde')
    expect(err(t, 'b', { type: 'annul' })).toBe('NOT_OWNER')
    expect(err(t, 'b', { type: 'annul' }, ctx({ a: away(4) }))).toBe('NOT_OWNER')
    expect(err(t, 'b', { type: 'annul' }, ctx({ a: away(6) }))).toBeNull()
    expect(err(t, 'e', { type: 'annul' }, ctx({ a: away(6) }))).toBe('NOT_OWNER')
  })
  test('sem partida não há o que encerrar', () => expect(err(withPlayers('abcd'), 'a', { type: 'annul' })).toBe('NO_MATCH'))
})

describe('dono ausente fora de partida', () => {
  test('a função passa ao conectado há mais tempo', () => {
    const x = ctx({ a: away(6), b: online(50), c: online(0) })
    const t = withPlayers('abcde')
    expect(effectiveOwner(t, x)).toBe('c')
    expect(effectiveOwner(t, ctx({ a: away(4) }))).toBe('a')
    expect(run(t, 'c', { type: 'shuffle' }, x).table.ownerId).toBe('c')
    expect(err(t, 'b', { type: 'shuffle' }, x)).toBe('NOT_OWNER')
  })
  test('durante a partida o dono continua o mesmo', () => {
    expect(effectiveOwner(started(), ctx({ a: away(6) }))).toBe('a')
  })
})

describe('jogar', () => {
  test('espectador não joga e sem partida ninguém joga', () => {
    expect(err(started('abcde'), 'e', WIN)).toBe('NOT_SEATED')
    expect(err(withPlayers('abcd'), 'a', WIN)).toBe('NO_MATCH')
  })
  test('erro de regra passa adiante', () => {
    const t = aboutToWin('abcd')
    expect(err(t, 'b', WIN)).toBe('NOT_YOUR_TURN')
  })
  test('fim da partida: resultado, sorteio e volta à sala sem iniciar outra', () => {
    const r = run(aboutToWin('abcde'), 'a', WIN)
    expect(r.ended).toBe('finished')
    const { table: t } = r
    expect(t).toMatchObject({ phase: 'lobby', match: null })
    expect(t.lastResult).toMatchObject({ winners: ['a', 'c'], losers: ['b', 'd'], scores: [3250, 0] })
    const out = t.lastResult!.draw!.out
    expect(t.queue).toEqual([out])
    expect(t.seats).toContain('e')
    expect(run(t, 'a', { type: 'start' }).table.lastResult).toBeNull()
  })
})
