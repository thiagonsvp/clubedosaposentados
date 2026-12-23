import type { CardId } from './cards.ts'
import type { Match } from './match.ts'
import type { Meld } from './melds.ts'
import type { Round, Seat } from './round.ts'

export interface MatchView extends Pick<Match, 'scores' | 'roundNumber' | 'status' | 'winner' | 'history' | 'lastMove'>,
  Pick<Round, 'turn' | 'phase' | 'mortosTaken' | 'vulnerable' | 'opened' | 'wentOut' | 'finalDiscardTurn'> {
  melds: [Meld[], Meld[]]
  discard: CardId[]
  stockCount: number
  mortosCount: number
  handCounts: number[]
  /** null para quem assiste. */
  hand: CardId[] | null
  /** Reveladas a todos somente depois que a rodada terminou. */
  finalHands: CardId[][] | null
  soleDiscard: CardId | null
  recentMoves: { seat: Seat; text: string }[]
}

/** Monta a visão campo a campo, para que nada novo no estado vaze sem querer. */
export function viewFor(m: Match, seat: Seat | null): MatchView {
  const r = m.round
  return {
    scores: m.scores,
    roundNumber: m.roundNumber,
    status: m.status,
    winner: m.winner,
    history: m.history,
    lastMove: m.lastMove,
    recentMoves: m.recentMoves ?? [],
    turn: r.turn,
    phase: r.phase,
    melds: r.melds,
    discard: r.discard,
    mortosTaken: r.mortosTaken,
    vulnerable: r.vulnerable,
    opened: r.opened,
    wentOut: r.wentOut,
    finalDiscardTurn: r.finalDiscardTurn,
    stockCount: r.stock.length,
    mortosCount: r.mortos.length,
    handCounts: r.hands.map((h) => h.length),
    hand: seat === null ? null : r.hands[seat],
    finalHands: m.status === 'round_over' || m.status === 'finished' ? r.hands.map((h) => [...h]) : null,
    soleDiscard: seat === r.turn ? r.soleDiscard : null,
  }
}
