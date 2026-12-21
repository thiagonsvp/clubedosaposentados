import { type CardId, rankOf, suitOf, valueOf } from './cards.ts'
import type { Match, MatchAction } from './match.ts'
import { buildMeld } from './melds.ts'
import { applyAction, type Action, type Seat, teamOf } from './round.ts'

/** Escolhe somente ações que a mesma regra dos jogadores aceita. */
export function chooseBotAction(match: Match, seat: Seat): MatchAction {
  const round = match.round
  const hand = round.hands[seat]

  if (round.phase === 'draw') {
    if (round.stock.length === 0) return { type: 'draw', from: 'discard' }
    const top = round.discard.at(-1)
    if (top !== undefined && round.discard.length <= 5) {
      const nearby = hand.filter((card) => suitOf(card) === suitOf(top) && Math.abs(rankOf(card) - rankOf(top)) <= 2)
      const extendsMeld = round.melds[teamOf(seat)].some((meld) =>
        typeof buildMeld(meld.id, [...meld.cards, top]) !== 'string')
      if (nearby.length >= 2 || extendsMeld) return { type: 'draw', from: 'discard' }
    }
    return { type: 'draw', from: 'stock' }
  }

  for (const action of meldCandidates(match, seat)) {
    if (applyAction(round, seat, action).ok) return action
  }

  const usefulness = (card: CardId) => rankOf(card) === 2 ? 99
    : hand.filter((other) => other !== card && suitOf(other) === suitOf(card)
      && Math.abs(rankOf(other) - rankOf(card)) <= 2).length
  const discards = [...hand].sort((a, b) => usefulness(a) - usefulness(b) || valueOf(a) - valueOf(b))
  for (const card of discards) {
    const action: Action = { type: 'discard', card }
    if (applyAction(round, seat, action).ok) return action
  }
  throw new Error('Robô sem descarte válido')
}

function* meldCandidates(match: Match, seat: Seat): Generator<Action> {
  const round = match.round
  const hand = round.hands[seat]
  const team = teamOf(seat)

  for (const meld of round.melds[team]) {
    for (const card of hand) {
      if (typeof buildMeld(meld.id, [...meld.cards, card]) !== 'string') {
        yield { type: 'extend', meldId: meld.id, cards: [card] }
      }
    }
  }

  const runs: CardId[][] = []
  for (const suit of 'SHDC') {
    const own = hand.filter((card) => suitOf(card) === suit)
    for (let low = 1; low <= 12; low++) {
      const run: CardId[] = []
      for (let rank = low; rank <= 14; rank++) {
        const card = own.find((candidate) => rankOf(candidate) === (rank === 14 ? 1 : rank) && !run.includes(candidate))
        if (card === undefined) break
        run.push(card)
      }
      if (run.length >= 3) runs.push(run)
    }
  }
  runs.sort((a, b) => b.length - a.length)

  const disjoint: CardId[][] = []
  for (const run of runs) {
    if (disjoint.every((other) => run.every((card) => !other.includes(card)))) disjoint.push(run)
  }
  if (disjoint.length > 1) yield { type: 'meld', melds: disjoint.map((cards) => ({ cards })) }
  for (const run of runs) yield { type: 'meld', melds: [{ cards: run }] }

  const wild = hand.find((card) => rankOf(card) === 2)
  if (wild !== undefined && hand.length <= 8) {
    for (const first of hand) for (const second of hand) {
      if (first >= second || first === wild || second === wild || suitOf(first) !== suitOf(second)) continue
      const cards = [first, second, wild]
      if (typeof buildMeld('bot', cards) !== 'string') yield { type: 'meld', melds: [{ cards }] }
    }
  }
}
