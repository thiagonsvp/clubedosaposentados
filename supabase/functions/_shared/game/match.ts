import { type CardId, type RandomInt, rankOf, suitOf } from './cards.ts'
import {
  type Action, applyAction, dealRound, nextSeat, type Round, type RoundScore, type RuleError, scoreRound, type Seat,
  type Team, teamOf,
} from './round.ts'

export const TARGET_SCORE = 3000
export const VULNERABLE_SCORE = 1500

export interface Match {
  scores: [number, number]
  roundNumber: number
  round: Round
  status: 'playing' | 'round_over' | 'finished'
  winner: Team | null
  history: [RoundScore, RoundScore][]
  lastMove: { seat: Seat; text: string } | null
  recentMoves?: { seat: Seat; text: string }[]
}

export type MatchAction = Action | { type: 'next_round' }
type Result = { ok: true; match: Match } | { ok: false; error: RuleError }

const SUIT_SYMBOL = { S: '♠', H: '♥', D: '♦', C: '♣' }
const RANK_LABEL = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
export const rankLabel = (card: CardId): string => RANK_LABEL[rankOf(card) - 1]
export const suitSymbol = (card: CardId): string => SUIT_SYMBOL[suitOf(card)]
export const cardLabel = (card: CardId): string => rankLabel(card) + suitSymbol(card)

export function newMatch(rnd: RandomInt): Match {
  return {
    scores: [0, 0],
    roundNumber: 1,
    round: dealRound(rnd(4) as Seat, [false, false], rnd),
    status: 'playing',
    winner: null,
    history: [],
    lastMove: null,
    recentMoves: [],
  }
}

/** Descrição pública: nunca diz qual carta veio do monte ou do morto. */
function describe(before: Round, after: Round, seat: Seat, a: Action): string {
  const team = teamOf(seat)
  let text: string
  if (a.type === 'draw') {
    text = a.from === 'stock' ? 'comprou do monte'
      : `pegou o lixo (${before.discard.length} ${before.discard.length === 1 ? 'carta' : 'cartas'}, topo ${cardLabel(before.discard.at(-1)!)})`
  } else if (a.type === 'meld') {
    const cards = a.melds.map((meld) => meld.cards.map(cardLabel).join(' ')).join(' · ')
    text = `${a.melds.length === 1 ? 'baixou um jogo' : `baixou ${a.melds.length} jogos`}: ${cards}`
  } else if (a.type === 'extend') {
    text = `aumentou um jogo com ${a.cards.map(cardLabel).join(' ')}`
  } else {
    text = `descartou ${cardLabel(a.card)}`
  }
  if (after.wentOut !== null) text += ' e bateu'
  else if (after.mortosTaken[team] > before.mortosTaken[team]) text += ' e pegou o morto'
  if (after.stock.length > before.stock.length) text += '. O monte acabou e um morto virou o monte'
  else if (after.finalDiscardTurn && !before.finalDiscardTurn) text += '. A próxima vez é a última: pelo lixo'
  return text
}

export function applyMatch(m: Match, seat: Seat, a: MatchAction, rnd: RandomInt): Result {
  if (a.type === 'next_round') {
    if (m.status !== 'round_over') return { ok: false, error: 'WRONG_PHASE' }
    const vulnerable = m.scores.map((s) => s >= VULNERABLE_SCORE) as [boolean, boolean]
    const round = dealRound(nextSeat(m.round.starter), vulnerable, rnd)
    return { ok: true, match: { ...m, roundNumber: m.roundNumber + 1, round, status: 'playing', lastMove: null, recentMoves: [] } }
  }

  const res = applyAction(m.round, seat, a)
  if (!res.ok) return res
  const lastMove = { seat, text: describe(m.round, res.round, seat, a) }
  const match: Match = { ...m, round: res.round, lastMove,
    recentMoves: [...(m.recentMoves ?? []), lastMove].slice(-20) }
  if (res.round.phase !== 'over') return { ok: true, match }

  const result = scoreRound(res.round)
  const scores: [number, number] = [m.scores[0] + result[0].total, m.scores[1] + result[1].total]
  const finished = Math.max(...scores) >= TARGET_SCORE && scores[0] !== scores[1]
  return {
    ok: true,
    match: {
      ...match,
      scores,
      history: [...m.history, result],
      status: finished ? 'finished' : 'round_over',
      winner: finished ? (scores[0] > scores[1] ? 0 : 1) : null,
    },
  }
}
