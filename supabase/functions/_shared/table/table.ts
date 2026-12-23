import { type CardId, type RandomInt, shuffled } from '../game/cards.ts'
import { chooseBotAction } from '../game/bot.ts'
import { applyMatch, type Match, type MatchAction, newMatch } from '../game/match.ts'
import type { RoundScore, RuleError, Seat } from '../game/round.ts'
import { type Draw, rotate, type Seats } from './rotation.ts'

export const OWNER_GRACE_MS = 5 * 60_000
export const BOT_STEP_MS = 1_200
export const isBotId = (id: string | null): id is string => id !== null && /^bot:[1-9]\d*$/.test(id)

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
  names?: Record<string, string>
  /** Cartas que cada jogador ainda tinha quando a partida terminou. */
  hands?: Record<string, CardId[]>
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
  botReadyAt?: number | null
  chat?: ChatMessage[]
}

export interface ChatMessage {
  seq: number
  playerId: string
  name: string
  text: string
  at: number
}

export type TableCommand =
  | { type: 'join'; name: string }
  | { type: 'leave' }
  | { type: 'arrange'; seats: Seats }
  | { type: 'shuffle' }
  | { type: 'replace'; seat: Seat }
  | { type: 'fill_bots' }
  | { type: 'clear_bots' }
  | { type: 'bot_step' }
  | { type: 'chat'; text: string }
  | { type: 'start' }
  | { type: 'annul' }
  | { type: 'play'; action: MatchAction }

export type TableError =
  | RuleError
  | 'NOT_MEMBER' | 'NOT_OWNER' | 'NOT_SEATED' | 'MATCH_RUNNING' | 'NO_MATCH' | 'SEATS_NOT_READY'
  | 'NOBODY_WAITING' | 'BAD_SEATS' | 'NO_EMPTY_SEAT' | 'BAD_CHAT'

export interface Ctx {
  now: number
  presence: Map<string, Presence>
  rnd: RandomInt
}

type Result = { ok: true; table: TableState; ended?: 'finished' | 'annulled' } | { ok: false; error: TableError }

export function newTable(ownerId: string, name: string): TableState {
  return {
    ownerId, members: { [ownerId]: name }, seats: [ownerId, null, null, null], queue: [], phase: 'lobby',
    match: null, lastResult: null, botReadyAt: null,
  }
}

function ownerIsAway(t: TableState, ctx: Ctx): boolean {
  const p = ctx.presence.get(t.ownerId)
  return !p?.online && ctx.now - (p?.lastSeen ?? 0) > OWNER_GRACE_MS
}

/** Entre os presentes, quem está conectado há mais tempo. */
function longestOnline(ids: string[], ctx: Ctx): string | undefined {
  return ids
    .filter((id) => !isBotId(id) && ctx.presence.get(id)?.online)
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

  if (cmd.type === 'chat') {
    const text = cmd.text.normalize('NFC').trim()
    if (!text || [...text].length > 300) return fail('BAD_CHAT')
    const chat = t.chat ?? []
    return done({ chat: [...chat.slice(-99), {
      seq: (chat.at(-1)?.seq ?? 0) + 1, playerId: actor, name: t.members[actor], text, at: ctx.now,
    }] })
  }

  if (cmd.type === 'leave') {
    if (t.phase === 'playing' && t.seats.includes(actor)) return fail('MATCH_RUNNING')
    const { [actor]: _, ...members } = t.members
    const rest = Object.keys(members)
    if (!rest.some((id) => !isBotId(id))) {
      return done({ members: {}, ownerId: actor, seats: [null, null, null, null], queue: [] })
    }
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
    return done({ phase: 'lobby', match: null, lastResult: null, botReadyAt: null }, 'annulled')
  }

  if (cmd.type === 'play') return play(t, actor, cmd.action, ctx)
  if (cmd.type === 'bot_step') {
    if (!t.match || t.match.status !== 'playing') return { ok: true, table: t }
    const seat = t.match.round.turn
    const botId = t.seats[seat]
    if (!isBotId(botId) || ctx.now < (t.botReadyAt ?? 0)) return { ok: true, table: t }
    return play(t, botId, chooseBotAction(t.match, seat), ctx)
  }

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
      const members = Object.fromEntries(Object.entries(t.members).filter(([id]) => !displaced.includes(id) || !isBotId(id)))
      return done({ ownerId, members, seats: cmd.seats,
        queue: [...t.queue.filter((id) => !chosen.includes(id)), ...displaced.filter((id) => !isBotId(id))] })
    }
    case 'shuffle':
      return done({ ownerId, seats: shuffled(t.seats, ctx.rnd) })
    case 'replace': {
      const next = t.queue.find((id) => ctx.presence.get(id)?.online)
      if (!next) return fail('NOBODY_WAITING')
      const old = t.seats[cmd.seat]
      const members = old && isBotId(old)
        ? Object.fromEntries(Object.entries(t.members).filter(([id]) => id !== old)) : t.members
      return done({
        ownerId, members,
        seats: t.seats.map((id, i) => (i === cmd.seat ? next : id)),
        queue: [...t.queue.filter((id) => id !== next), ...(old && !isBotId(old) ? [old] : [])],
      })
    }
    case 'fill_bots': {
      if (!t.seats.includes(null)) return fail('NO_EMPTY_SEAT')
      const members = { ...t.members }
      let number = 1
      const seats = t.seats.map((id) => {
        if (id !== null) return id
        while (Object.hasOwn(members, `bot:${number}`)) number++
        const botId = `bot:${number}`
        members[botId] = `Robô ${number}`
        number++
        return botId
      })
      return done({ ownerId, members, seats })
    }
    case 'clear_bots': {
      if (!t.seats.some(isBotId)) return { ok: true, table: t }
      const members = Object.fromEntries(Object.entries(t.members).filter(([id]) => !isBotId(id)))
      return done({ ownerId, members, seats: t.seats.map((id) => isBotId(id) ? null : id),
        queue: t.queue.filter((id) => !isBotId(id)) })
    }
    case 'start': {
      if (!t.seats.every((id) => id !== null && (isBotId(id) || ctx.presence.get(id)?.online))) return fail('SEATS_NOT_READY')
      const match = newMatch(ctx.rnd)
      return done({ ownerId, phase: 'playing', match, lastResult: null,
        botReadyAt: botDue(t.seats, match, ctx.now) })
    }
  }
}

function join(t: TableState, actor: string, name: string): Result {
  if (Object.hasOwn(t.members, actor)) return { ok: true, table: t }
  const empty = !Object.keys(t.members).some((id) => !isBotId(id))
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
  if (match.status !== 'finished') return { ok: true, table: { ...t, match, botReadyAt: botDue(t.seats, match, ctx.now) } }

  const winner = match.winner!
  const pair = (team: number) => [t.seats[team]!, t.seats[team + 2]!]
  const online = new Set([...ctx.presence].filter(([, p]) => p.online).map(([id]) => id))
  for (const id of t.seats) if (isBotId(id)) online.add(id)
  const next = rotate(t.seats, winner, t.queue, online, ctx.rnd)
  const queue = next.queue.filter((id) => !isBotId(id))
  const members = Object.fromEntries(Object.entries(t.members).filter(([id]) => !isBotId(id) || next.seats.includes(id)))
  return {
    ok: true,
    ended: 'finished',
    table: {
      ...t,
      phase: 'lobby',
      match: null,
      botReadyAt: null,
      members,
      seats: next.seats,
      queue,
      lastResult: {
        winners: pair(winner), losers: pair(1 - winner), scores: match.scores, history: match.history,
        draw: next.draw, names: t.members,
        hands: Object.fromEntries(t.seats.map((id, seat) => [id!, [...match.round.hands[seat]]])),
      },
    },
  }
}

function botDue(seats: Seats, match: Match, now: number): number | null {
  return match.status === 'playing' && isBotId(seats[match.round.turn]) ? now + BOT_STEP_MS : null
}
