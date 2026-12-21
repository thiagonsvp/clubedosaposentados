import { expect } from 'vitest'
import { type CardId, rankOf, suitOf } from '../supabase/functions/_shared/game/cards.ts'
import { applyMatch, type Match, type MatchAction, newMatch } from '../supabase/functions/_shared/game/match.ts'
import { buildMeld } from '../supabase/functions/_shared/game/melds.ts'
import { type Seat, teamOf } from '../supabase/functions/_shared/game/round.ts'
import { seeded } from './helpers.ts'

export interface Stats { rounds: number; wentOut: number; stockEnd: number; secondMorto: number }

function checkCards(m: Match) {
  const r = m.round
  const seen = new Uint8Array(104)
  let total = 0
  const count = (cards: CardId[]) => { for (const card of cards) { seen[card]++; total++ } }
  r.hands.forEach(count)
  r.mortos.forEach(count)
  count(r.stock)
  count(r.discard)
  for (const team of r.melds) for (const meld of team) count(meld.cards)
  if (total !== 104 || seen.includes(0)) throw new Error(`baralho corrompido: ${total} cartas`)
}

/** Baixadas e aumentos plausíveis para a mão atual, em ordem de preferência. */
function* plays(m: Match, seat: Seat): Generator<MatchAction> {
  const r = m.round
  const hand = r.hands[seat]
  for (const meld of r.melds[teamOf(seat)]) {
    for (const card of hand) {
      const rank = rankOf(card)
      const near = rank === 2 ? hand.length <= 4
        : suitOf(card) === meld.suit && (rank === 1 || meld.wildIndex !== null || rank === meld.low - 1 || rank === meld.low + meld.cards.length)
      if (near && typeof buildMeld('t', [...meld.cards, card]) !== 'string') {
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
        const card = own.find((x) => rankOf(x) === (rank === 14 ? 1 : rank) && !run.includes(x))
        if (card === undefined) break
        run.push(card)
      }
      if (run.length >= 3) runs.push(run)
    }
  }
  for (const run of runs) yield { type: 'meld', melds: [{ cards: run }] }
  // Mão curta: gasta o curinga para tentar zerar.
  const wild = hand.find((card) => rankOf(card) === 2)
  if (wild !== undefined && hand.length <= 7) {
    for (const x of hand) for (const y of hand) {
      if (x < y && suitOf(x) === suitOf(y) && x !== wild && y !== wild && typeof buildMeld('t', [x, y, wild]) !== 'string') {
        yield { type: 'meld', melds: [{ cards: [x, y, wild] }] }
      }
    }
  }
  // Vulnerável: tenta abrir com vários jogos disjuntos.
  const disjoint = runs.filter((run, i) => runs.slice(0, i).every((o) => o.every((x) => !run.includes(x))))
  if (disjoint.length > 1) yield { type: 'meld', melds: disjoint.map((cards) => ({ cards })) }
}

/** Quanto menos vizinhas do mesmo naipe, mais cedo a carta é descartada. */
function byUselessness(hand: CardId[]): CardId[] {
  const worth = (card: CardId) => rankOf(card) === 2 ? 99
    : hand.filter((o) => suitOf(o) === suitOf(card) && rankOf(o) !== rankOf(card) && Math.abs(rankOf(o) - rankOf(card)) <= 2).length
  return hand.map((card) => ({ card, w: worth(card) })).sort((a, b) => a.w - b.w).map((x) => x.card)
}

export function simulate(seed: number, stats: Stats) {
  const rnd = seeded(seed)
  const pileChance = [0, 0, 20, 60][seed % 4]
  let m = newMatch(rnd)
  const go = (seat: Seat, a: MatchAction): boolean => {
    const res = applyMatch(m, seat, a, rnd)
    if (!res.ok) return false
    if (res.match.round.mortosTaken.some((n, i) => n === 2 && m.round.mortosTaken[i] === 1)) {
      if (a.type === 'discard') throw new Error('segundo morto da dupla pego com descarte')
      stats.secondMorto++
    }
    m = res.match
    checkCards(m)
    return true
  }
  for (let rounds = 0; m.status !== 'finished' && rounds < 60; rounds++) {
    for (let turns = 0; m.status === 'playing'; turns++) {
      if (turns > 400) throw new Error('rodada não termina')
      const seat = m.round.turn
      const from = m.round.stock.length === 0 || (m.round.discard.length > 0 && rnd(100) < pileChance) ? 'discard' : 'stock'
      expect(go(seat, { type: 'draw', from }), 'comprar é sempre possível').toBe(true)
      for (let again = true; again && m.status === 'playing';) {
        again = false
        for (const a of plays(m, seat)) if (go(seat, a)) { again = true; break }
      }
      if (m.status !== 'playing') break
      const done = byUselessness(m.round.hands[seat]).some((card) => go(seat, { type: 'discard', card }))
      expect(done, 'sempre há descarte possível').toBe(true)
    }
    stats.rounds++
    if (m.round.wentOut !== null) stats.wentOut++
    else stats.stockEnd++
    if (m.status === 'round_over') go(rnd(4) as Seat, { type: 'next_round' })
  }
}

export function runBatch(from: number, count: number) {
  const stats: Stats = { rounds: 0, wentOut: 0, stockEnd: 0, secondMorto: 0 }
  for (let i = 0; i < count; i++) simulate(from + i, stats)
  return stats
}
