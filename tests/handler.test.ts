import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import type { Db } from '../supabase/functions/_shared/server/db.ts'
import { createHandler } from '../supabase/functions/_shared/server/handler.ts'
import type { TableView } from '../supabase/functions/_shared/server/store.ts'
import { BOT_STEP_MS, type TableCommand, type TableState } from '../supabase/functions/_shared/table/table.ts'
import { c, cs, seeded } from './helpers.ts'
import { testDb } from './testdb.ts'

const T0 = Date.parse('2026-12-21T20:00:00Z')
let db: Db
let clock = T0
let notified: [string, number][] = []
let notifyFails = false
let handler: (r: Request) => Promise<Response>

beforeAll(async () => {
  db = (await testDb()).db
  handler = createHandler({
    db, groupCode: 'g', now: () => new Date(clock), rnd: seeded(4),
    notify: async (id, v) => { notified.push([id, v]); if (notifyFails) throw new Error('fora do ar') },
  })
})
beforeEach(async () => {
  clock = T0
  notified = []
  notifyFails = false
  await db.query('truncate public.buraco_players, public.buraco_tables, public.buraco_matches cascade')
})

async function raw(body: string, token?: string) {
  const res = await handler(new Request('http://x/api', {
    method: 'POST', body, headers: token ? { authorization: `Bearer ${token}` } : {},
  }))
  return { status: res.status, json: await res.json() }
}
async function api(op: string, body: object = {}, token?: string) {
  const { json } = await raw(JSON.stringify({ op, ...body }), token)
  return json as { ok: boolean; data: any; error?: { code: string; message: string } }
}
const send = (token: string, tableId: string, version: number, cmd: object, requestId: string = crypto.randomUUID()) =>
  api('command', { tableId, version, requestId, cmd }, token)

/** Senha pesada de calcular: cria sessões direto no banco só quando preciso de muitas pessoas. */
async function setup(names: string[], start = true) {
  const people = await Promise.all(names.map(async (name) => (await api('register', { name, pin: '1234', groupCode: 'g' })).data))
  const tokens: string[] = people.map((p) => p.token)
  const { tableId } = (await api('createTable', {}, tokens[0])).data
  for (const t of tokens.slice(1)) await send(t, tableId, 0, { type: 'join' })
  let view: TableView = (await api('view', { tableId }, tokens[0])).data
  if (start) view = (await send(tokens[0], tableId, view.version, { type: 'start' })).data
  return { people, tokens, tableId: tableId as string, view }
}
const stateOf = async (id: string) =>
  (await db.query<{ state: TableState; version: number }>('select state, version from public.buraco_tables where id = $1', [id]))[0]
const setState = (id: string, state: TableState) => db.query('update public.buraco_tables set state = $2 where id = $1', [id, state])
const FOUR = ['Ana', 'Beto', 'Caio', 'Duda']

describe('acesso', () => {
  test('chat sincroniza nomes e texto UTF-8 entre jogadores e aceita versão antiga', async () => {
    const { tokens, tableId, view } = await setup(['João & Érica', 'Lúcia'], false)
    const first = await send(tokens[0], tableId, view.version, { type: 'chat', text: 'Olá, Lúcia! ♠' })
    expect(first.data.chat).toMatchObject([{ name: 'João & Érica', text: 'Olá, Lúcia! ♠' }])
    const second = await send(tokens[1], tableId, view.version, { type: 'chat', text: 'Oi, João!' })
    expect(second.data.chat).toHaveLength(2)
    expect((await api('view', { tableId }, tokens[0])).data.chat[1].text).toBe('Oi, João!')
    const outsider = (await api('register', { name: 'Visitante', pin: '1234', groupCode: 'g' })).data.token
    expect((await send(outsider, tableId, second.data.version, { type: 'chat', text: 'oi' })).error?.code).toBe('NOT_MEMBER')
  })
  test('nome de robô antigo com codificação incorreta aparece corrigido', async () => {
    const { tokens: [owner], tableId, view } = await setup(['Ana'], false)
    await send(owner, tableId, view.version, { type: 'fill_bots' })
    const { state } = await stateOf(tableId)
    await setState(tableId, { ...state, members: { ...state.members, 'bot:1': 'RobÃ´ 1' } })
    expect((await api('view', { tableId }, owner)).data.members.find((m: { id: string }) => m.id === 'bot:1').name).toBe('Robô 1')
    expect((await api('myTables', {}, owner)).data[0].names).toContain('Robô 1')
  })
  test('sem token é 401; quem não entrou na mesa não vê nada', async () => {
    expect((await raw('{"op":"ranking"}')).status).toBe(401)
    const { tableId } = await setup(['Ana'], false)
    const beto = (await api('register', { name: 'Beto', pin: '1234', groupCode: 'g' })).data.token
    expect((await api('view', { tableId }, beto)).error?.code).toBe('NOT_MEMBER')
    expect((await send(beto, tableId, 0, { type: 'join' })).data.seats[1]).not.toBeNull()
    expect((await api('view', { tableId }, beto)).ok).toBe(true)
  })
  test('cadastro e entrada devolvem o código do grupo para montar convites', async () => {
    const r = await api('register', { name: 'Ana', pin: '1234', groupCode: 'g' })
    expect(r.data).toMatchObject({ name: 'Ana', groupCode: 'g' })
    expect((await api('login', { name: 'ana', pin: '1234' })).data.groupCode).toBe('g')
  })
  test('pedido malformado é 400, nunca 500', async () => {
    const { tokens: [t], tableId } = await setup(['Ana'], false)
    const cmd = (x: unknown) => JSON.stringify({ op: 'command', tableId, version: 1, requestId: crypto.randomUUID(), cmd: x })
    const bad = [
      '{', '[]', 'null', '{"op":"nada"}', '{"op":"view","tableId":"abc"}', '{"op":"command"}',
      cmd(null), cmd({ type: 'x' }), cmd({ type: 'arrange', seats: 'abcd' }), cmd({ type: 'replace', seat: 9 }),
      cmd({ type: 'play', action: { type: 'discard', card: 'AS' } }),
      cmd({ type: 'play', action: { type: 'discard', card: 104 } }),
      cmd({ type: 'play', action: { type: 'meld', melds: [{ cards: [1, 2.5, 3] }] } }),
      cmd({ type: 'play', action: { type: 'draw', from: 'mortos' } }),
      cmd({ type: 'play', action: { type: 'extend', meldId: 1, cards: [] } }),
    ]
    for (const body of bad) expect([body, (await raw(body, t)).status]).toEqual([body, 400])
    expect((await raw('{"op":"login","name":1}')).status).toBe(400)
  })
  test('sair da conta cancela só a sessão deste aparelho', async () => {
    const { tokens: [t] } = await setup(['Ana'], false)
    const other = (await api('login', { name: 'Ana', pin: '1234' })).data.token
    expect(await api('logout', {}, t)).toEqual({ ok: true, data: null })
    expect((await api('myTables', {}, t)).error?.code).toBe('UNAUTHENTICATED')
    expect((await api('myTables', {}, other)).ok).toBe(true)
  })
  test('sessão vale 180 dias', async () => {
    const { tokens: [t] } = await setup(['Ana'], false)
    await db.query("update public.buraco_sessions set created_at = now() - interval '179 days'")
    expect((await api('myTables', {}, t)).ok).toBe(true)
    await db.query("update public.buraco_sessions set created_at = now() - interval '181 days'")
    expect((await api('myTables', {}, t)).error?.code).toBe('UNAUTHENTICATED')
  })
  test('mesa inexistente', async () => {
    const { tokens: [t] } = await setup(['Ana'], false)
    expect((await api('view', { tableId: crypto.randomUUID() }, t)).error?.code).toBe('TABLE_NOT_FOUND')
  })
})

describe('jogadas', () => {
  test('cada ação do robô espera seu intervalo e gera uma versão visível', async () => {
    const { tokens: [owner], tableId, view: lobby } = await setup(['Solo'], false)
    const filled = (await send(owner, tableId, lobby.version, { type: 'fill_bots' })).data
    const started = (await send(owner, tableId, filled.version, { type: 'start' })).data
    const { state } = await stateOf(tableId)
    await setState(tableId, { ...state, botReadyAt: clock + BOT_STEP_MS,
      match: { ...state.match!, round: { ...state.match!.round, turn: 1, phase: 'draw' } } })
    const before = (await api('view', { tableId }, owner)).data
    expect(before.botReadyAt).toBe(clock + BOT_STEP_MS)
    expect((await send(owner, tableId, started.version, { type: 'bot_step' })).data.version).toBe(before.version)
    clock += BOT_STEP_MS
    const drawn = (await send(owner, tableId, started.version, { type: 'bot_step' })).data
    expect(drawn).toMatchObject({ version: before.version + 1, match: { phase: 'play', lastMove: { seat: 1, text: 'comprou do monte' } } })
    expect(drawn.match.recentMoves).toHaveLength(1)
    expect(drawn.botReadyAt).toBe(clock + BOT_STEP_MS)
    expect((await send(owner, tableId, started.version, { type: 'bot_step' })).data.version).toBe(drawn.version)
  })
  test('jogada válida sobe a versão em 1 e avisa uma vez', async () => {
    const { tokens, tableId, view } = await setup(FOUR)
    notified = []
    const r = await send(tokens[view.match!.turn], tableId, view.version, { type: 'play', action: { type: 'draw', from: 'stock' } })
    expect(r.data).toMatchObject({ version: view.version + 1, match: { phase: 'play', stockCount: 37 } })
    expect(notified).toEqual([[tableId, view.version + 1]])
  })
  test('erro de regra traz a explicação e não muda nada', async () => {
    const { tokens, tableId, view } = await setup(FOUR)
    const other = tokens[(view.match!.turn + 1) % 4]
    const r = await send(other, tableId, view.version, { type: 'play', action: { type: 'draw', from: 'stock' } })
    expect(r.error).toEqual({ code: 'NOT_YOUR_TURN', message: 'Ainda não é a sua vez.' })
    expect((await stateOf(tableId)).version).toBe(view.version)
  })
  test('mesmo pedido repetido, em sequência ou junto, joga uma vez só', async () => {
    const { tokens, tableId, view } = await setup(FOUR)
    const t = tokens[view.match!.turn]
    const id = crypto.randomUUID()
    const go = () => send(t, tableId, view.version, { type: 'play', action: { type: 'draw', from: 'stock' } }, id)
    const all = [...(await Promise.all([go(), go()])), await go()]
    for (const r of all) expect(r.data).toMatchObject({ version: view.version + 1, match: { stockCount: 37 } })
  })
  test('dois aparelhos: mesma mão, e a tela velha é recusada', async () => {
    const { tokens, tableId, view } = await setup(FOUR)
    const seat = view.match!.turn
    const second = (await api('login', { name: FOUR[seat], pin: '1234' })).data.token
    const hand = (await api('view', { tableId }, tokens[seat])).data.match.hand
    expect((await api('view', { tableId }, second)).data.match.hand).toEqual(hand)
    const draw: TableCommand = { type: 'play', action: { type: 'draw', from: 'stock' } }
    await send(tokens[seat], tableId, view.version, draw)
    const before = await stateOf(tableId)
    expect((await send(second, tableId, view.version, draw)).error?.code).toBe('STALE_VERSION')
    expect(await stateOf(tableId)).toEqual(before)
  })
  test('falha no aviso não desfaz a jogada', async () => {
    const { tokens, tableId, view } = await setup(FOUR)
    notifyFails = true
    const r = await send(tokens[view.match!.turn], tableId, view.version, { type: 'play', action: { type: 'draw', from: 'stock' } })
    expect(r.ok).toBe(true)
  })
  test('cada um recebe só o que pode ver', async () => {
    const { tokens, tableId } = await setup([...FOUR, 'Eva'])
    const { hands, stock, mortos } = (await stateOf(tableId)).state.match!.round
    for (const [i, t] of tokens.entries()) {
      const v = (await api('view', { tableId }, t)).data
      expect(v.mySeat).toBe(i < 4 ? i : null)
      expect(v.match.hand).toEqual(i < 4 ? hands[i] : null)
      const text = JSON.stringify(v)
      for (const secret of [stock, ...mortos, ...hands.filter((_, s) => s !== i)]) expect(text).not.toContain(JSON.stringify(secret))
      expect(v).not.toHaveProperty('state')
      expect(v.match).not.toHaveProperty('round')
    }
  })
})

describe('presença', () => {
  test('até 25 segundos é presente; depois, ausente, e a conexão recomeça', async () => {
    const { tokens, tableId, people } = await setup(['Ana', 'Beto'], false)
    const beto = async () => (await api('view', { tableId }, tokens[0])).data.members.find((m: any) => m.id === people[1].playerId).online
    const since = async () => (await db.query<{ s: Date }>(
      'select connected_since s from public.buraco_table_members where player_id = $1', [people[1].playerId]))[0].s.getTime()
    clock = T0 + 25_000
    expect([await beto(), await since()]).toEqual([true, T0])
    clock = T0 + 26_000
    expect(await beto()).toBe(false)
    await api('view', { tableId }, tokens[1])
    expect([await beto(), await since()]).toEqual([true, T0 + 26_000])
  })
  test('sair da mesa', async () => {
    const { tokens, tableId } = await setup(['Ana', 'Beto'], false)
    expect(await send(tokens[1], tableId, 0, { type: 'leave' })).toEqual({ ok: true, data: null })
    expect((await api('view', { tableId }, tokens[1])).error?.code).toBe('NOT_MEMBER')
    expect((await api('myTables', {}, tokens[1])).data).toEqual([])
    expect((await api('myTables', {}, tokens[0])).data).toEqual([{ id: tableId, phase: 'lobby', names: ['Ana'] }])
  })
})

describe('fim e ranking', () => {
  async function nearEnd(names: string[]) {
    const s = await setup(names)
    const { state } = await stateOf(s.tableId)
    const m = state.match!
    const clean = buildMeld('x', cs('AC 2C 3C 4C 5C 6C 7C')) as Meld
    await setState(s.tableId, {
      ...state,
      match: {
        ...m, scores: [2990, 0],
        round: { ...m.round, turn: 0, phase: 'play', mortos: [], mortosTaken: [1, 1], melds: [[clean], []], hands: [cs('9S'), [], [], []] },
      },
    })
    return s
  }
  test('a partida terminada conta para os quatro', async () => {
    const { tokens, tableId, view } = await nearEnd([...FOUR, 'Eva'])
    const r = await send(tokens[0], tableId, view.version, { type: 'play', action: { type: 'discard', card: c('9S') } })
    expect(r.data).toMatchObject({ phase: 'lobby', match: null, lastResult: { scores: [3340, 0] } })
    expect(await db.query('select status, score_a, score_b from public.buraco_matches')).toEqual([{ status: 'finished', score_a: 3340, score_b: 0 }])
    expect(await db.query('select 1 from public.buraco_match_players')).toHaveLength(4)
    const ranking = (await api('ranking', {}, tokens[4])).data
    expect(ranking.map((x: any) => [x.name, x.wins, x.matches, x.rate])).toEqual([
      ['Ana', 1, 1, 1], ['Caio', 1, 1, 1], ['Beto', 0, 1, 0], ['Duda', 0, 1, 0], ['Eva', 0, 0, 0],
    ])
  })
  test('partida com robôs revela as mãos, mas não conta no ranking', async () => {
    const { people, tokens, tableId, view } = await nearEnd(FOUR)
    const { state } = await stateOf(tableId)
    await setState(tableId, { ...state,
      seats: [people[0].playerId, 'bot:1', 'bot:2', 'bot:3'],
      members: { ...state.members, 'bot:1': 'Robô 1', 'bot:2': 'Robô 2', 'bot:3': 'Robô 3' },
      match: { ...state.match!, round: { ...state.match!.round,
        hands: [cs('9S'), cs('KD'), cs('3D'), cs('4D')],
      } },
    })
    const result = await send(tokens[0], tableId, view.version, { type: 'play', action: { type: 'discard', card: c('9S') } })
    expect(result.data.lastResult.hands).toEqual({
      [people[0].playerId]: [], 'bot:1': cs('KD'), 'bot:2': cs('3D'), 'bot:3': cs('4D'),
    })
    expect(await db.query('select player_id from public.buraco_match_players')).toHaveLength(1)
    const ranking = (await api('ranking', {}, tokens[0])).data
    expect(ranking.find((row: { playerId: string }) => row.playerId === people[0].playerId))
      .toMatchObject({ wins: 0, matches: 0 })
  })
  test('a encerrada não conta', async () => {
    const { tokens, tableId, view } = await setup(FOUR)
    const r = await send(tokens[0], tableId, view.version, { type: 'annul' })
    expect(r.data).toMatchObject({ phase: 'lobby', match: null })
    expect(await db.query('select status from public.buraco_matches')).toEqual([{ status: 'annulled' }])
    expect((await api('ranking', {}, tokens[0])).data.every((x: any) => x.matches === 0)).toBe(true)
  })
  test('empate em vitórias: maior aproveitamento primeiro', async () => {
    const { people, tokens } = await setup([...FOUR, 'Eva', 'Fábio', 'Gabi'], false)
    const opponents = people.slice(4).map((p) => p.playerId)
    const add = (won: number, lost: number, playerId: string) => db.query(
      `with m as (insert into public.buraco_matches (status, score_a, score_b, ended_at)
         select 'finished', 0, 0, now() from generate_series(1, $1::int) returning id),
       n as (select id, row_number() over () as i from m)
       insert into public.buraco_match_players (match_id, player_id, team, won)
       select n.id, players.id, players.team, players.id = $3::uuid and n.i <= $2::int
       from n cross join (values ($3::uuid, 0), ($4::uuid, 1), ($5::uuid, 0), ($6::uuid, 1)) players(id, team)`,
      [won + lost, won, playerId, ...opponents])
    await add(2, 2, people[0].playerId)
    await add(2, 0, people[1].playerId)
    await add(3, 9, people[2].playerId)
    expect((await api('ranking', {}, tokens[0])).data.map((x: any) => x.name).slice(0, 4))
      .toEqual(['Caio', 'Beto', 'Ana', 'Duda'])
  })
})

test('CORS responde ao navegador', async () => {
  const res = await handler(new Request('http://x/api', { method: 'OPTIONS' }))
  expect([res.status, res.headers.get('access-control-allow-origin')]).toEqual([204, '*'])
})
