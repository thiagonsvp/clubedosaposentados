import { expect, test } from 'vitest'
import { applyMatch, type Match, newMatch } from '../supabase/functions/_shared/game/match.ts'
import type { Seat } from '../supabase/functions/_shared/game/round.ts'
import { viewFor } from '../supabase/functions/_shared/game/view.ts'
import { c, seeded } from './helpers.ts'

const KEYS = [
  'discard', 'finalDiscardTurn', 'finalHands', 'hand', 'handCounts', 'history', 'lastMove', 'melds', 'mortosCount', 'mortosTaken', 'opened', 'phase',
  'recentMoves', 'roundNumber', 'scores', 'soleDiscard', 'status', 'stockCount', 'turn', 'vulnerable', 'wentOut', 'winner',
]
/** Todos os arrays da visão que poderiam carregar cartas. */
const cardsIn = (v: ReturnType<typeof viewFor>) =>
  [...(v.hand ?? []), ...v.discard, ...v.melds.flat().flatMap((m) => m.cards)]

const start = newMatch(seeded(5))
const drawn = applyMatch(start, start.round.turn, { type: 'draw', from: 'stock' }, seeded(5))
const match = (drawn as { match: Match }).match

test.each<[Seat | null]>([[0], [1], [2], [3], [null]])('assento %s só recebe o que pode ver', (seat) => {
  const v = viewFor(match, seat)
  expect(Object.keys(v).sort()).toEqual(KEYS)
  expect(v.hand).toEqual(seat === null ? null : match.round.hands[seat])
  expect(v.finalHands).toBeNull()
  const hidden = new Set([
    ...match.round.stock, ...match.round.mortos.flat(),
    ...match.round.hands.flatMap((h, i) => (i === seat ? [] : h)),
  ])
  expect(cardsIn(v).filter((card) => hidden.has(card))).toEqual([])
  expect([v.stockCount, v.mortosCount]).toEqual([37, 2])
  expect(v.handCounts.toSorted()).toEqual([11, 11, 11, 12])
})
test('ao terminar a rodada, todas as mãos aparecem para jogadores e espectadores', () => {
  const ended: Match = { ...match, status: 'round_over', round: { ...match.round, phase: 'over' } }
  for (const seat of [0, 1, 2, 3, null] as const) {
    expect(viewFor(ended, seat).finalHands).toEqual(ended.round.hands)
  }
})
test('a carta única do lixo só aparece para quem está na vez', () => {
  const m: Match = { ...match, round: { ...match.round, turn: 1, soleDiscard: c('9S') } }
  expect([0, 1, 2, 3, null].map((s) => viewFor(m, s as Seat | null).soleDiscard)).toEqual([null, c('9S'), null, null, null])
})
