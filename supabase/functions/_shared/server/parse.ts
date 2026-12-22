import { type CardId, DECK_SIZE } from '../game/cards.ts'
import type { MatchAction } from '../game/match.ts'
import type { WildSide } from '../game/melds.ts'
import type { Seat } from '../game/round.ts'
import { isBotId, type TableCommand } from '../table/table.ts'
import { ApiError } from './auth.ts'

type Raw = Record<string, unknown>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const badRequest = () => new ApiError('BAD_REQUEST', 'Pedido inválido. Atualize a página e tente de novo.')

export function object(x: unknown): Raw {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) throw badRequest()
  return x as Raw
}
export function text(x: unknown): string {
  if (typeof x !== 'string' || x.length > 200) throw badRequest()
  return x
}
export function uuid(x: unknown): string {
  if (typeof x !== 'string' || !UUID.test(x)) throw badRequest()
  return x
}
const seatId = (x: unknown): string => typeof x === 'string' && isBotId(x) ? x : uuid(x)
export function integer(x: unknown, min: number, max: number): number {
  if (!Number.isInteger(x) || (x as number) < min || (x as number) > max) throw badRequest()
  return x as number
}
function list<T>(x: unknown, max: number, item: (v: unknown) => T): T[] {
  if (!Array.isArray(x) || x.length > max) throw badRequest()
  return x.map(item)
}
function oneOf<T extends string>(x: unknown, options: readonly T[]): T {
  if (!options.includes(x as T)) throw badRequest()
  return x as T
}

const card = (x: unknown): CardId => integer(x, 0, DECK_SIZE - 1)
const cards = (x: unknown) => list(x, DECK_SIZE, card)
const side = (x: unknown): { side?: WildSide } => (x === undefined ? {} : { side: oneOf(x, ['low', 'high']) })

function parseAction(x: unknown): MatchAction {
  const a = object(x)
  switch (a.type) {
    case 'draw':
      return { type: 'draw', from: oneOf(a.from, ['stock', 'discard']) }
    case 'meld':
      return {
        type: 'meld',
        melds: list(a.melds, 40, (m) => {
          const meld = object(m)
          return { cards: cards(meld.cards), ...side(meld.side) }
        }),
      }
    case 'extend':
      return { type: 'extend', meldId: text(a.meldId), cards: cards(a.cards), ...side(a.side) }
    case 'discard':
      return { type: 'discard', card: card(a.card) }
    case 'next_round':
      return { type: 'next_round' }
  }
  throw badRequest()
}

/** Reconstrói o comando só com campos conhecidos. O nome vem da sessão, nunca do pedido. */
export function parseCommand(x: unknown, name: string): TableCommand {
  const cmd = object(x)
  switch (cmd.type) {
    case 'join':
      return { type: 'join', name }
    case 'leave':
    case 'shuffle':
    case 'fill_bots':
    case 'clear_bots':
    case 'bot_step':
    case 'start':
    case 'annul':
      return { type: cmd.type }
    case 'arrange':
      return { type: 'arrange', seats: list(cmd.seats, 4, (s) => (s === null ? null : seatId(s))) }
    case 'replace':
      return { type: 'replace', seat: integer(cmd.seat, 0, 3) as Seat }
    case 'play':
      return { type: 'play', action: parseAction(cmd.action) }
    case 'chat': {
      if (typeof cmd.text !== 'string' || [...cmd.text].length > 300) throw badRequest()
      return { type: 'chat', text: cmd.text }
    }
  }
  throw badRequest()
}
