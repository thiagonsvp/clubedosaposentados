import type { RandomInt } from '../game/cards.ts'
import { RULE_MESSAGES, type Seat } from '../game/round.ts'
import { type MatchView, viewFor } from '../game/view.ts'
import type { Seats } from '../table/rotation.ts'
import {
  applyTable, canAnnul, type Ctx, effectiveOwner, type MatchResult, newTable, type TableCommand, type TableError,
  type TableState, type ChatMessage, isBotId,
} from '../table/table.ts'
import { ApiError } from './auth.ts'
import type { Db, Sql } from './db.ts'

export const ONLINE_MS = 25_000

export interface TableView {
  id: string
  version: number
  phase: 'lobby' | 'playing'
  ownerId: string
  mySeat: Seat | null
  members: { id: string; name: string; online: boolean; bot: boolean }[]
  seats: Seats
  queue: string[]
  lastResult: MatchResult | null
  match: MatchView | null
  canAnnul: boolean
  botReadyAt: number | null
  serverNow: number
  chat: ChatMessage[]
}

export interface RankingRow {
  playerId: string
  name: string
  wins: number
  matches: number
  rate: number
}

export interface Actor {
  playerId: string
  name: string
}

const TABLE_MESSAGES: Record<TableError, string> = {
  ...RULE_MESSAGES,
  NOT_MEMBER: 'Você ainda não entrou nesta mesa.',
  NOT_OWNER: 'Só o dono da mesa pode fazer isso.',
  NOT_SEATED: 'Você está assistindo a esta partida.',
  MATCH_RUNNING: 'Há uma partida em andamento.',
  NO_MATCH: 'Não há partida em andamento.',
  SEATS_NOT_READY: 'Para começar, os quatro lugares precisam estar ocupados por quem está presente.',
  NOBODY_WAITING: 'Não há ninguém presente na fila.',
  BAD_SEATS: 'Essa arrumação de lugares não é válida.',
  NO_EMPTY_SEAT: 'Todos os lugares já estão ocupados.',
  BAD_CHAT: 'Escreva uma mensagem de até 300 caracteres.',
}
const tableError = (code: TableError) => new ApiError(code, TABLE_MESSAGES[code], code === 'NOT_MEMBER' ? 403 : 409)
const displayName = (id: string, name: string) => isBotId(id) ? `Robô ${id.slice(4)}` : name

interface Row { state: TableState; version: number }

async function loadTable(sql: Sql, id: string, lock = false): Promise<Row> {
  const [row] = await sql.query<Row>(
    `select state, version from public.buraco_tables where id = $1 ${lock ? 'for update' : ''}`, [id])
  if (!row) throw new ApiError('TABLE_NOT_FOUND', 'Essa mesa não existe mais.', 404)
  return row
}

async function touch(sql: Sql, tableId: string, playerId: string, now: Date): Promise<void> {
  await sql.query(
    `insert into public.buraco_table_members as m (table_id, player_id, last_seen, connected_since) values ($1, $2, $3, $3)
     on conflict (table_id, player_id) do update set
       connected_since = case when m.last_seen < $4::timestamptz then excluded.last_seen else m.connected_since end,
       last_seen = excluded.last_seen`,
    [tableId, playerId, now, new Date(now.getTime() - ONLINE_MS)])
}

async function context(sql: Sql, tableId: string, now: Date, rnd: RandomInt): Promise<Ctx> {
  const rows = await sql.query<{ player_id: string; last_seen: Date; connected_since: Date }>(
    'select player_id, last_seen, connected_since from public.buraco_table_members where table_id = $1', [tableId])
  return {
    now: now.getTime(),
    rnd,
    presence: new Map(rows.map((r) => [r.player_id, {
      online: now.getTime() - r.last_seen.getTime() <= ONLINE_MS,
      lastSeen: r.last_seen.getTime(),
      connectedSince: r.connected_since.getTime(),
    }])),
  }
}

function toView(id: string, { state: t, version }: Row, playerId: string, ctx: Ctx): TableView {
  const seat = t.seats.indexOf(playerId)
  const mySeat = seat < 0 ? null : (seat as Seat)
  return {
    id,
    version,
    phase: t.phase,
    ownerId: effectiveOwner(t, ctx),
    mySeat,
    members: Object.entries(t.members).map(([memberId, name]) => ({
      id: memberId, name: displayName(memberId, name),
      bot: isBotId(memberId), online: isBotId(memberId) || (ctx.presence.get(memberId)?.online ?? false),
    })),
    seats: t.seats,
    queue: t.queue,
    lastResult: t.lastResult && { ...t.lastResult,
      names: t.lastResult.names && Object.fromEntries(Object.entries(t.lastResult.names)
        .map(([id, name]) => [id, displayName(id, name)])) },
    match: t.match && viewFor(t.match, mySeat),
    canAnnul: canAnnul(t, playerId, ctx),
    botReadyAt: t.botReadyAt ?? null,
    serverNow: ctx.now,
    chat: t.chat ?? [],
  }
}

export async function createTable(db: Db, actor: Actor, now: Date): Promise<{ tableId: string }> {
  return db.tx(async (sql) => {
    const [{ id }] = await sql.query<{ id: string }>(
      'insert into public.buraco_tables (state, created_at, updated_at) values ($1, $2, $2) returning id',
      [newTable(actor.playerId, actor.name), now])
    await touch(sql, id, actor.playerId, now)
    return { tableId: id }
  })
}

export async function myTables(db: Db, actor: Actor): Promise<{ id: string; phase: string; names: string[] }[]> {
  const rows = await db.query<{ id: string; phase: string; members: Record<string, string> }>(
    `select t.id, t.state->>'phase' as phase, t.state->'members' as members
     from public.buraco_table_members m join public.buraco_tables t on t.id = m.table_id
     where m.player_id = $1 order by t.updated_at desc limit 20`, [actor.playerId])
  return rows.map((r) => ({ id: r.id, phase: r.phase,
    names: Object.entries(r.members).map(([id, name]) => displayName(id, name)) }))
}

export async function viewTable(db: Db, id: string, actor: Actor, now: Date, rnd: RandomInt): Promise<TableView> {
  const row = await loadTable(db, id)
  if (!Object.hasOwn(row.state.members, actor.playerId)) throw tableError('NOT_MEMBER')
  await touch(db, id, actor.playerId, now)
  return toView(id, row, actor.playerId, await context(db, id, now, rnd))
}

export interface CommandInput {
  tableId: string
  version: number
  requestId: string
  cmd: TableCommand
}

/** `changed` é a nova versão quando algo mudou, para avisar as outras telas. */
export async function runCommand(db: Db, input: CommandInput, actor: Actor, now: Date, rnd: RandomInt):
  Promise<{ view: TableView | null; changed: number | null }> {
  const { tableId, cmd } = input
  return db.tx(async (sql) => {
    // A trava na mesa põe os comandos em fila; tudo abaixo vê o resultado do anterior.
    const row = await loadTable(sql, tableId, true)
    const free = cmd.type === 'join' || cmd.type === 'leave' || cmd.type === 'bot_step' || cmd.type === 'chat'
    const [repeated] = await sql.query('select 1 from public.buraco_moves where request_id = $1 and table_id = $2 and player_id = $3',
      [input.requestId, tableId, actor.playerId])
    const isMember = Object.hasOwn(row.state.members, actor.playerId)
    if (repeated && !isMember) return { view: null, changed: null }
    if (!isMember && cmd.type !== 'join') throw tableError('NOT_MEMBER')
    await touch(sql, tableId, actor.playerId, now)
    const ctx = await context(sql, tableId, now, rnd)
    if (repeated) return { view: toView(tableId, row, actor.playerId, ctx), changed: null }
    if (!free && input.version !== row.version) {
      throw new ApiError('STALE_VERSION', 'A mesa mudou neste instante. Confira e tente de novo.', 409)
    }

    const res = applyTable(row.state, actor.playerId, cmd, ctx)
    if (!res.ok) throw tableError(res.error)
    if (res.table === row.state) return { view: toView(tableId, row, actor.playerId, ctx), changed: null }
    const next: Row = { state: res.table, version: row.version + 1 }
    await sql.query('update public.buraco_tables set state = $2, version = $3, updated_at = $4 where id = $1',
      [tableId, next.state, next.version, now])
    await sql.query(
      'insert into public.buraco_moves (table_id, player_id, request_id, version, command, created_at) values ($1, $2, $3, $4, $5, $6)',
      [tableId, actor.playerId, input.requestId, next.version, cmd, now])
    if (res.ended) await recordMatch(sql, tableId, row.state, next.state, res.ended, now)
    if (cmd.type === 'leave') {
      await sql.query('delete from public.buraco_table_members where table_id = $1 and player_id = $2', [tableId, actor.playerId])
      return { view: null, changed: next.version }
    }
    return { view: toView(tableId, next, actor.playerId, ctx), changed: next.version }
  })
}

async function recordMatch(
  sql: Sql, tableId: string, before: TableState, after: TableState, status: 'finished' | 'annulled', now: Date,
): Promise<void> {
  const result = after.lastResult
  const [a, b] = result?.scores ?? before.match!.scores
  const [{ id }] = await sql.query<{ id: string }>(
    'insert into public.buraco_matches (table_id, status, score_a, score_b, ended_at) values ($1, $2, $3, $4, $5) returning id',
    [tableId, status, a, b, now])
  for (const [seat, playerId] of before.seats.entries()) {
    if (isBotId(playerId)) continue
    await sql.query('insert into public.buraco_match_players (match_id, player_id, team, won) values ($1, $2, $3, $4)',
      [id, playerId, seat % 2, result?.winners.includes(playerId!) ?? false])
  }
}

export async function ranking(db: Db): Promise<RankingRow[]> {
  const rows = await db.query<Omit<RankingRow, 'rate'>>(
    `select p.id as "playerId", p.name,
       count(ranked.id) filter (where mp.won)::int as wins,
       count(ranked.id)::int as matches
     from public.buraco_players p
     left join public.buraco_match_players mp on mp.player_id = p.id
     left join (
       select m.id
       from public.buraco_matches m
       join public.buraco_match_players participant on participant.match_id = m.id
       where m.status = 'finished'
       group by m.id
       having count(*) = 4
     ) ranked on ranked.id = mp.match_id
     group by p.id, p.name`)
  return rows
    .map((r) => ({ ...r, rate: r.matches === 0 ? 0 : r.wins / r.matches }))
    .sort((a, b) => b.wins - a.wins || b.rate - a.rate || a.name.localeCompare(b.name, 'pt-BR'))
}
