import { type RandomInt, shuffled } from '../game/cards.ts'
import { applyMatch, type Match, type MatchAction, newMatch } from '../game/match.ts'
import type { RoundScore, RuleError, Seat } from '../game/round.ts'
import { type Draw, rotate, type Seats } from './rotation.ts'

export const OWNER_GRACE_MS = 5 * 60_000

export interface Presence {
  online: boolean
  connectedSince: number
  lastSeen: number
}

export interface MatchResult {
  winners: string[]
  losers: string[]
  scores: [number, number]
  history: [RoundScore, RoundScore][]
  draw: Draw | null
}

export interface TableState {
  ownerId: string
  /** id -> nome */
  members: Record<string, string>
  seats: Seats
  queue: string[]
  phase: 'lobby' | 'playing'
  match: Match | null
  lastResult: MatchResult | null
}

export type TableCommand =
  | { type: 'join'; name: string }
  | { type: 'leave' }
  | { type: 'arrange'; seats: Seats }
  | { type: 'shuffle' }
  | { type: 'replace'; seat: Seat }
  | { type: 'start' }
  | { type: 'annul' }
  | { type: 'play'; action: MatchAction }

export type TableError =
  | RuleError
  | 'NOT_MEMBER' | 'NOT_OWNER' | 'NOT_SEATED' | 'MATCH_RUNNING' | 'NO_MATCH' | 'SEATS_NOT_READY'
  | 'NOBODY_WAITING' | 'BAD_SEATS'

export interface Ctx {
  now: number
  presence: Map<string, Presence>
  rnd: RandomInt
}

type Result = { ok: true; table: TableState; ended?: 'finished' | 'annulled' } | { ok: false; error: TableError }

export function newTable(ownerId: string, name: string): TableState {
  return {
    ownerId, members: { [ownerId]: name }, seats: [ownerId, null, null, null], queue: [], phase: 'lobby',
    match: null, lastResult: null,
  }
}

function ownerIsAway(t: TableState, ctx: Ctx): boolean {
  const p = ctx.presence.get(t.ownerId)
  return !p?.online && ctx.now - (p?.lastSeen ?? 0) > OWNER_GRACE_MS
}

/** Entre os presentes, quem está conectado há mais tempo. */
function longestOnline(ids: string[], ctx: Ctx): string | undefined {
  return ids
    .filter((id) => ctx.presence.get(id)?.online)
    .sort((a, b) => ctx.presence.get(a)!.connectedSince - ctx.presence.get(b)!.connectedSince)[0]
}

/** Fora de partida, a função passa adiante se o dono sumir. */
export function effectiveOwner(t: TableState, ctx: Ctx): string {
  if (t.phase === 'playing' || !ownerIsAway(t, ctx)) return t.ownerId
  return longestOnline(Object.keys(t.members), ctx) ?? t.ownerId
}

export function canAnnul(t: TableState, actor: string, ctx: Ctx): boolean {
  return t.phase === 'playing' && (actor === t.ownerId || (t.seats.includes(actor) && ownerIsAway(t, ctx)))
}

export function applyTable(t: TableState, actor: string, cmd: TableCommand, ctx: Ctx): Result {
  const fail = (error: TableError): Result => ({ ok: false, error })
  const done = (over: Partial<TableState>, ended?: 'finished' | 'annulled'): Result =>
    ({ ok: true, table: { ...t, ...over }, ...(ended && { ended }) })

  if (cmd.type === 'join') return join(t, actor, cmd.name)
  if (!Object.hasOwn(t.members, actor)) return fail('NOT_MEMBER')

  if (cmd.type === 'leave') {
    if (t.phase === 'playing' && t.seats.includes(actor)) return fail('MATCH_RUNNING')
    const { [actor]: _, ...members } = t.members
    const rest = Object.keys(members)
    // Na sala, o lugar que vagou é de quem espera há mais tempo e está presente.
    const heir = t.seats.includes(actor) ? t.queue.find((id) => ctx.presence.get(id)?.online) ?? null : null
    const ownerId = t.ownerId === actor ? longestOnline(rest, ctx) ?? rest[0] ?? actor : t.ownerId
    return done({
      members, ownerId, seats: t.seats.map((id) => (id === actor ? heir : id)),
      queue: t.queue.filter((id) => id !== actor && id !== heir),
    })
  }

  if (cmd.type === 'annul') {
    if (t.phase !== 'playing') return fail('NO_MATCH')
    if (!canAnnul(t, actor, ctx)) return fail('NOT_OWNER')
    return done({ phase: 'lobby', match: null, lastResult: null }, 'annulled')
  }

  if (cmd.type === 'play') return play(t, actor, cmd.action, ctx)

  // Daqui em diante, só o dono e só na sala de espera.
  if (t.phase === 'playing') return fail('MATCH_RUNNING')
  if (actor !== effectiveOwner(t, ctx)) return fail('NOT_OWNER')
  const ownerId = actor

  switch (cmd.type) {
    case 'arrange': {
      const chosen = cmd.seats.filter((id) => id !== null)
      if (cmd.seats.length !== 4 || new Set(chosen).size !== chosen.length || chosen.some((id) => !Object.hasOwn(t.members, id))) {
        return fail('BAD_SEATS')
      }
      const displaced = t.seats.filter((id) => id !== null && !chosen.includes(id)) as string[]
      return done({ ownerId, seats: cmd.seats, queue: [...t.queue.filter((id) => !chosen.includes(id)), ...displaced] })
    }
    case 'shuffle':
      return done({ ownerId, seats: shuffled(t.seats, ctx.rnd) })
    case 'replace': {
      const next = t.queue.find((id) => ctx.presence.get(id)?.online)
      if (!next) return fail('NOBODY_WAITING')
      const old = t.seats[cmd.seat]
      return done({
        ownerId,
        seats: t.seats.map((id, i) => (i === cmd.seat ? next : id)),
        queue: [...t.queue.filter((id) => id !== next), ...(old ? [old] : [])],
      })
    }
    case 'start':
      if (!t.seats.every((id) => id !== null && ctx.presence.get(id)?.online)) return fail('SEATS_NOT_READY')
      return done({ ownerId, phase: 'playing', match: newMatch(ctx.rnd), lastResult: null })
  }
}

function join(t: TableState, actor: string, name: string): Result {
  if (Object.hasOwn(t.members, actor)) return { ok: true, table: t }
  const empty = Object.keys(t.members).length === 0
  const table = { ...t, ownerId: empty ? actor : t.ownerId, members: { ...t.members, [actor]: name } }
  // Com gente esperando, quem chega entra no fim da fila, mesmo havendo lugar vago.
  const free = t.phase === 'lobby' && t.queue.length === 0 ? t.seats.indexOf(null) : -1
  if (free < 0) return { ok: true, table: { ...table, queue: [...t.queue, actor] } }
  return { ok: true, table: { ...table, seats: t.seats.map((id, i) => (i === free ? actor : id)) } }
}

function play(t: TableState, actor: string, action: MatchAction, ctx: Ctx): Result {
  if (!t.match) return { ok: false, error: 'NO_MATCH' }
  const seat = t.seats.indexOf(actor)
  if (seat < 0) return { ok: false, error: 'NOT_SEATED' }
  const res = applyMatch(t.match, seat as Seat, action, ctx.rnd)
  if (!res.ok) return res
  const { match } = res
  if (match.status !== 'finished') return { ok: true, table: { ...t, match } }

  const winner = match.winner!
  const pair = (team: number) => [t.seats[team]!, t.seats[team + 2]!]
  const online = new Set([...ctx.presence].filter(([, p]) => p.online).map(([id]) => id))
  const next = rotate(t.seats, winner, t.queue, online, ctx.rnd)
  return {
    ok: true,
    ended: 'finished',
    table: {
      ...t,
      phase: 'lobby',
      match: null,
      seats: next.seats,
      queue: next.queue,
      lastResult: {
        winners: pair(winner), losers: pair(1 - winner), scores: match.scores, history: match.history, draw: next.draw,
      },
    },
  }
}
