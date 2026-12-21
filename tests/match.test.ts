import { describe, expect, test } from 'vitest'
import { applyMatch, type Match, type MatchAction, newMatch } from '../supabase/functions/_shared/game/match.ts'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import type { Seat } from '../supabase/functions/_shared/game/round.ts'
import { c, cs, seeded } from './helpers.ts'

const rnd = seeded(7)
const meld = (id: string, names: string) => buildMeld(id, cs(names)) as Meld
const CLEAN = meld('x', 'AC 2C 3C 4C 5C 6C 7C') // 50 na mesa + 200

function play(m: Match, seat: Seat, a: MatchAction): Match {
  const res = applyMatch(m, seat, a, rnd)
  if (!res.ok) throw new Error(res.error)
  return res.match
}

/** O assento 0 está a um descarte de bater, o que rende 350 à dupla 0. */
function aboutToEnd(scores: [number, number], over: Partial<Match['round']> = {}): Match {
  const m = newMatch(rnd)
  return {
    ...m, scores,
    round: {
      ...m.round, turn: 0, starter: 0, phase: 'play', mortos: [], mortosTaken: [1, 1],
      melds: [[CLEAN], []], hands: [cs('9S'), [], [], []], ...over,
    },
  }
}
const end = (m: Match) => play(m, 0, { type: 'discard', card: c('9S') })

describe('partida', () => {
  test('começa zerada, sem ninguém vulnerável', () => {
    const m = newMatch(seeded(1))
    expect([m.scores, m.roundNumber, m.status, m.winner, m.round.vulnerable])
      .toEqual([[0, 0], 1, 'playing', null, [false, false]])
  })
  test('soma a rodada e guarda o histórico', () => {
    const m = end(aboutToEnd([100, 200], { hands: [cs('9S'), cs('AS'), [], cs('KS')] }))
    expect([m.scores, m.status, m.history.length]).toEqual([[450, 175], 'round_over', 1])
  })
  test('a pontuação pode ficar negativa', () => {
    expect(end(aboutToEnd([0, 0], { hands: [cs('9S'), cs('AS'), [], []] })).scores[1]).toBe(-15)
  })
  test('vulnerável com 1.500 no início da rodada, não com 1.499', () => {
    const m = play(end(aboutToEnd([1150, 1499])), 2, { type: 'next_round' })
    expect([m.scores, m.round.vulnerable]).toEqual([[1500, 1499], [true, false]])
  })
  test('3.000 exatos encerram', () => {
    const m = end(aboutToEnd([2650, 0]))
    expect([m.scores[0], m.status, m.winner]).toEqual([3000, 'finished', 0])
    expect(applyMatch(m, 0, { type: 'next_round' }, rnd).ok).toBe(false)
  })
  test('as duas acima de 3.000: vence a maior', () => {
    expect(end(aboutToEnd([2700, 3200]))).toMatchObject({ status: 'finished', winner: 1 })
  })
  test('empate acima de 3.000 pede outra rodada', () => {
    expect(end(aboutToEnd([2700, 3050]))).toMatchObject({ status: 'round_over', winner: null })
  })
  test('próxima rodada: qualquer jogador, só depois do fim, e o iniciante avança', () => {
    const live = aboutToEnd([0, 0])
    expect(applyMatch(live, 0, { type: 'next_round' }, rnd)).toEqual({ ok: false, error: 'WRONG_PHASE' })
    const m = play(end(live), 3, { type: 'next_round' })
    expect([m.roundNumber, m.status, m.round.starter, m.round.turn, m.round.phase]).toEqual([2, 'playing', 1, 1, 'draw'])
  })
  test('a última jogada é descrita sem revelar a carta comprada', () => {
    let m = newMatch(seeded(3))
    m = play(m, m.round.turn, { type: 'draw', from: 'stock' })
    expect(m.lastMove?.text).toBe('comprou do monte')
    expect(end(aboutToEnd([0, 0])).lastMove).toEqual({ seat: 0, text: 'descartou 9♠ e bateu' })
    const refill = end(aboutToEnd([0, 0], { stock: [], mortos: [cs('AS KS')], hands: [cs('9S 8S'), [], [], []] }))
    expect(refill.lastMove?.text).toBe('descartou 9♠. O monte acabou e um morto virou o monte')
  })
})
