import { type CardId, type RandomInt, shuffledDeck, valueOf } from './cards.ts'
import { buildMeld, isCleanCanasta, type Meld, type MeldError, meldBonus, type WildSide } from './melds.ts'

export type Seat = 0 | 1 | 2 | 3
export type Team = 0 | 1
export const teamOf = (seat: Seat): Team => (seat % 2) as Team
export const nextSeat = (seat: Seat): Seat => ((seat + 1) % 4) as Seat

export const OPENING_MINIMUM = 75
const HAND = 11
const LAST_MORTO_MIN_STOCK = 3
const NO_MORTO_PENALTY = 100

export interface Round {
  hands: CardId[][]
  stock: CardId[]
  discard: CardId[]
  mortos: CardId[][]
  melds: [Meld[], Meld[]]
  mortosTaken: [number, number]
  opened: [boolean, boolean]
  vulnerable: [boolean, boolean]
  turn: Seat
  starter: Seat
  phase: 'draw' | 'play' | 'over'
  /** Carta única pega do lixo nesta vez: não pode voltar para lá. */
  soleDiscard: CardId | null
  /** Depois que monte e mortos acabam, a próxima pessoa joga uma última vez pelo lixo. */
  finalDiscardTurn: boolean
  nextMeldId: number
  wentOut: Seat | null
}

export type Action =
  | { type: 'draw'; from: 'stock' | 'discard' }
  | { type: 'meld'; melds: { cards: CardId[]; side?: WildSide }[] }
  | { type: 'extend'; meldId: string; cards: CardId[]; side?: WildSide }
  | { type: 'discard'; card: CardId }

export type RuleError =
  | MeldError
  | 'NOT_YOUR_TURN' | 'WRONG_PHASE' | 'CARD_NOT_IN_HAND' | 'PILE_EMPTY' | 'NOT_YOUR_MELD'
  | 'NEEDS_75' | 'SAME_CARD_BACK' | 'CANNOT_EMPTY_HAND' | 'WOULD_BE_STUCK'

export const RULE_MESSAGES: Record<RuleError, string> = {
  TOO_SHORT: 'Um jogo precisa de pelo menos 3 cartas.',
  MIXED_SUITS: 'O jogo precisa ser todo do mesmo naipe.',
  NOT_SEQUENCE: 'Essas cartas não formam uma sequência com no máximo um curinga.',
  NOT_YOUR_TURN: 'Ainda não é a sua vez.',
  WRONG_PHASE: 'Essa jogada não cabe neste momento da vez.',
  CARD_NOT_IN_HAND: 'Essa carta não está na sua mão.',
  PILE_EMPTY: 'Não há cartas para comprar aí.',
  NOT_YOUR_MELD: 'Esse jogo não é da sua dupla.',
  NEEDS_75: 'Vocês estão vulneráveis: a primeira baixada precisa somar 75 pontos.',
  SAME_CARD_BACK: 'Você pegou essa carta sozinha do lixo e não pode devolvê-la na mesma vez.',
  CANNOT_EMPTY_HAND: 'Você ainda não pode ficar sem cartas: falta poder pegar o morto ou bater.',
  WOULD_BE_STUCK: 'Assim sobraria uma carta que você não pode descartar.',
}

type Result = { ok: true; round: Round } | { ok: false; error: RuleError }

export function dealRound(starter: Seat, vulnerable: [boolean, boolean], rnd: RandomInt): Round {
  const deck = shuffledDeck(rnd)
  const take = () => deck.splice(0, HAND)
  return {
    hands: [take(), take(), take(), take()],
    mortos: [take(), take()],
    stock: deck,
    discard: [],
    melds: [[], []],
    mortosTaken: [0, 0],
    opened: [false, false],
    vulnerable: [...vulnerable],
    turn: starter,
    starter,
    phase: 'draw',
    soleDiscard: null,
    finalDiscardTurn: false,
    nextMeldId: 1,
    wentOut: null,
  }
}

type Outcome = 'morto' | 'out' | null

/** O que acontece se a mão zerar agora, baixando tudo ou descartando a última. */
export function emptyHandOutcome(r: Round, team: Team): { direct: Outcome; discard: Outcome } {
  if (r.mortos.length === 0) {
    const out = r.melds[team].some(isCleanCanasta) ? 'out' : null
    return { direct: out, discard: out }
  }
  if (r.mortos.length === 1 && r.stock.length < LAST_MORTO_MIN_STOCK) return { direct: null, discard: null }
  return { direct: 'morto', discard: r.mortosTaken[team] === 0 ? 'morto' : null }
}

/** Tira as cartas da mão, ou devolve null se alguma não estiver lá. */
function without(hand: CardId[], cards: CardId[]): CardId[] | null {
  const left = [...hand]
  for (const card of cards) {
    const at = left.indexOf(card)
    if (at < 0) return null
    left.splice(at, 1)
  }
  return left
}

function resolveEmptyHand(r: Round, seat: Seat, outcome: 'morto' | 'out') {
  if (outcome === 'out') {
    r.phase = 'over'
    r.wentOut = seat
  } else {
    r.hands[seat] = r.mortos.shift()!
    r.mortosTaken[teamOf(seat)]++
  }
}

/** Confere se dá para terminar a vez com a mão que sobrou e resolve a mão vazia. */
function settleAfterMeld(r: Round, seat: Seat): RuleError | null {
  const hand = r.hands[seat]
  const outcome = emptyHandOutcome(r, teamOf(seat))
  if (hand.length === 0) {
    if (!outcome.direct) return 'CANNOT_EMPTY_HAND'
    resolveEmptyHand(r, seat, outcome.direct)
  } else if (hand.length === 1 && (!outcome.discard || hand[0] === r.soleDiscard)) {
    return 'WOULD_BE_STUCK'
  }
  return null
}

function apply(r: Round, seat: Seat, a: Action): RuleError | null {
  const team = teamOf(seat)
  if (r.phase === 'over') return 'WRONG_PHASE'
  if (r.turn !== seat) return 'NOT_YOUR_TURN'
  if ((a.type === 'draw') !== (r.phase === 'draw')) return 'WRONG_PHASE'

  switch (a.type) {
    case 'draw': {
      if ((a.from === 'stock' ? r.stock : r.discard).length === 0) return 'PILE_EMPTY'
      if (a.from === 'stock') {
        r.hands[seat].push(r.stock.pop()!)
      } else {
        r.soleDiscard = r.discard.length === 1 ? r.discard[0] : null
        r.hands[seat].push(...r.discard)
        r.discard = []
      }
      r.phase = 'play'
      return null
    }
    case 'meld': {
      if (a.melds.length === 0) return 'TOO_SHORT'
      const all = a.melds.flatMap((m) => m.cards)
      const left = without(r.hands[seat], all)
      if (!left) return 'CARD_NOT_IN_HAND'
      for (const m of a.melds) {
        const built = buildMeld(String(r.nextMeldId++), m.cards, m.side)
        if (typeof built === 'string') return built
        r.melds[team].push(built)
      }
      const points = all.reduce((sum, card) => sum + valueOf(card), 0)
      if (r.vulnerable[team] && !r.opened[team] && points < OPENING_MINIMUM) return 'NEEDS_75'
      r.opened[team] = true
      r.hands[seat] = left
      return settleAfterMeld(r, seat)
    }
    case 'extend': {
      const at = r.melds[team].findIndex((m) => m.id === a.meldId)
      if (at < 0) return 'NOT_YOUR_MELD'
      if (a.cards.length === 0) return 'TOO_SHORT'
      const left = without(r.hands[seat], a.cards)
      if (!left) return 'CARD_NOT_IN_HAND'
      const built = buildMeld(a.meldId, [...r.melds[team][at].cards, ...a.cards], a.side)
      if (typeof built === 'string') return built
      r.melds[team][at] = built
      r.hands[seat] = left
      return settleAfterMeld(r, seat)
    }
    case 'discard': {
      const left = without(r.hands[seat], [a.card])
      if (!left) return 'CARD_NOT_IN_HAND'
      if (a.card === r.soleDiscard) return 'SAME_CARD_BACK'
      const outcome = emptyHandOutcome(r, team).discard
      if (left.length === 0 && !outcome) return 'CANNOT_EMPTY_HAND'
      r.hands[seat] = left
      r.discard.push(a.card)
      r.soleDiscard = null
      if (left.length === 0) resolveEmptyHand(r, seat, outcome!)
      if (r.wentOut !== null) return null
      // Monte vazio: um morto que ficou na mesa vira o monte, sem contar como pego.
      if (r.stock.length === 0) r.stock = r.mortos.shift() ?? []
      if (r.stock.length === 0 && r.finalDiscardTurn) {
        r.phase = 'over'
      } else {
        if (r.stock.length === 0) r.finalDiscardTurn = true
        r.turn = nextSeat(seat)
        r.phase = 'draw'
      }
      return null
    }
  }
}

/** Copia os contêineres que `apply` altera; os jogos em si são trocados, nunca editados. */
function cloneRound(r: Round): Round {
  return {
    ...r,
    hands: r.hands.map((h) => [...h]),
    stock: [...r.stock],
    discard: [...r.discard],
    mortos: [...r.mortos],
    melds: [[...r.melds[0]], [...r.melds[1]]],
    mortosTaken: [...r.mortosTaken],
    opened: [...r.opened],
  }
}

export function applyAction(r: Round, seat: Seat, a: Action): Result {
  const round = cloneRound(r)
  const error = apply(round, seat, a)
  return error ? { ok: false, error } : { ok: true, round }
}

export interface RoundScore {
  table: number
  bonus: number
  out: number
  hand: number
  /** Multa da dupla que não pegou nenhum morto. */
  morto: number
  total: number
}

export function scoreRound(r: Round): [RoundScore, RoundScore] {
  const sum = (cards: CardId[]) => cards.reduce((total, card) => total + valueOf(card), 0)
  const score = (team: Team): RoundScore => {
    const table = sum(r.melds[team].flatMap((m) => m.cards))
    const bonus = r.melds[team].reduce((total, m) => total + meldBonus(m), 0)
    const out = r.wentOut !== null && teamOf(r.wentOut) === team ? 100 : 0
    const hand = r.wentOut === null ? 0 : sum([...r.hands[team], ...r.hands[team + 2]])
    const morto = r.mortosTaken[team] === 0 ? NO_MORTO_PENALTY : 0
    return { table, bonus, out, hand, morto, total: table + bonus + out - hand - morto }
  }
  return [score(0), score(1)]
}
