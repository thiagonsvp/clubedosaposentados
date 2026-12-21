import { type CardId, rankOf, suitOf, valueOf } from './cards.ts'
import type { Match, MatchAction } from './match.ts'
import { buildMeld, isCleanCanasta, meldBonus } from './melds.ts'
import { applyAction, type Action, type Round, type Seat, teamOf } from './round.ts'

/** O robô avalia jogadas reais pelas mesmas regras usadas para uma pessoa. */
export function chooseBotAction(match: Match, seat: Seat): MatchAction {
  const round = match.round
  if (round.phase === 'draw') return chooseDraw(round, seat)

  const play = bestPlay(round, seat)
  if (play) return play

  const hand = round.hands[seat]
  const discards = [...hand].sort((a, b) => keepValue(a, hand, round, seat) - keepValue(b, hand, round, seat))
  for (const card of discards) {
    const action: Action = { type: 'discard', card }
    if (applyAction(round, seat, action).ok) return action
  }
  throw new Error('Robô sem descarte válido')
}

function chooseDraw(round: Round, seat: Seat): Action {
  if (round.stock.length === 0) return { type: 'draw', from: 'discard' }
  const top = round.discard.at(-1)
  if (top === undefined) return { type: 'draw', from: 'stock' }

  const team = teamOf(seat)
  const hand = round.hands[seat]
  const extendsTeam = round.melds[team].some((meld) =>
    typeof buildMeld(meld.id, [...meld.cards, top]) !== 'string')
  if (extendsTeam) return { type: 'draw', from: 'discard' }

  const taken = applyAction(round, seat, { type: 'draw', from: 'discard' })
  if (taken.ok) {
    const plays = meldActions(taken.round.hands[seat])
    const usesTop = plays.some((action) => action.melds.some((meld) => meld.cards.includes(top))
      && applyAction(taken.round, seat, action).ok)
    if (usesTop) return { type: 'draw', from: 'discard' }
  }

  // Uma pilha maior só interessa se várias cartas combinam com a mão ou com os jogos da dupla.
  const useful = round.discard.filter((card) => keepValue(card, [...hand, ...round.discard], round, seat) >= 20).length
  return round.discard.length >= 3 && useful >= Math.ceil(round.discard.length / 2)
    ? { type: 'draw', from: 'discard' } : { type: 'draw', from: 'stock' }
}

function bestPlay(round: Round, seat: Seat): Action | null {
  const hand = round.hands[seat]
  const team = teamOf(seat)
  let best: Action | null = null
  let bestValue = 0
  const tryAction = (action: Action) => {
    const result = applyAction(round, seat, action)
    if (!result.ok) return
    const used = action.type === 'extend' ? action.cards : action.type === 'meld' ? action.melds.flatMap((m) => m.cards) : []
    const before = round.melds[team]
    const after = result.round.melds[team]
    const bonus = after.reduce((n, m) => n + meldBonus(m), 0) - before.reduce((n, m) => n + meldBonus(m), 0)
    const clean = after.filter(isCleanCanasta).length - before.filter(isCleanCanasta).length
    const wilds = used.filter((card) => rankOf(card) === 2).length
    const value = used.reduce((n, card) => n + valueOf(card) + 4, 0) + bonus + clean * 100
      - (bonus === 0 ? wilds * 25 : 0)
      + (result.round.mortosTaken[team] > round.mortosTaken[team] ? 250 : 0)
      + (result.round.wentOut !== null ? 500 : 0)
    if (value > bestValue) { best = action; bestValue = value }
  }

  for (const meld of round.melds[team]) {
    const compatible = hand.filter((card) => rankOf(card) === 2 || suitOf(card) === meld.suit)
    for (const card of compatible) tryAction({ type: 'extend', meldId: meld.id, cards: [card] })
    for (let i = 0; i < compatible.length; i++) for (let j = i + 1; j < compatible.length; j++) {
      tryAction({ type: 'extend', meldId: meld.id, cards: [compatible[i], compatible[j]] })
    }
  }

  const melds = meldActions(hand)
  for (const action of melds) tryAction(action)

  // Na abertura vulnerável, duas ou três sequências juntas podem atingir 75 pontos.
  if (round.vulnerable[team] && !round.opened[team]) {
    const candidates = [...'SHDC'].flatMap((suit) => melds
      .filter((action) => action.melds[0].cards.some((card) => rankOf(card) !== 2 && suitOf(card) === suit))
      .sort((a, b) => meldWorth(b.melds[0].cards) - meldWorth(a.melds[0].cards)).slice(0, 7))
    for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
      const first = candidates[i].melds[0]
      const second = candidates[j].melds[0]
      if (!disjoint(first.cards, second.cards)) continue
      const pair = [first, second]
      if (pair.flatMap((m) => m.cards).reduce((n, card) => n + valueOf(card), 0) >= 75) {
        tryAction({ type: 'meld', melds: pair })
      } else {
        for (let k = j + 1; k < candidates.length; k++) {
          const third = candidates[k].melds[0]
          if (disjoint(first.cards, third.cards) && disjoint(second.cards, third.cards)) {
            tryAction({ type: 'meld', melds: [...pair, third] })
          }
        }
      }
    }
  }
  return best
}

function meldWorth(cards: CardId[]): number {
  return cards.reduce((n, card) => n + valueOf(card), 0) + cards.length * 4
}

function disjoint(a: CardId[], b: CardId[]): boolean {
  return a.every((card) => !b.includes(card))
}

/** Sequências de três ou mais cartas, inclusive uma falta coberta por um 2. */
function meldActions(hand: CardId[]): Extract<Action, { type: 'meld' }>[] {
  const actions: Extract<Action, { type: 'meld' }>[] = []
  const seen = new Set<string>()
  const wilds = hand.filter((card) => rankOf(card) === 2)
  for (const suit of 'SHDC') for (let low = 1; low <= 12; low++) for (let high = low + 2; high <= 14; high++) {
    const cards: CardId[] = []
    let missing = 0
    for (let position = low; position <= high; position++) {
      const rank = position === 14 ? 1 : position
      const card = hand.find((candidate) => suitOf(candidate) === suit && rankOf(candidate) === rank && !cards.includes(candidate))
      if (card === undefined) missing++
      else cards.push(card)
      if (missing > 1) break
    }
    if (missing > 1) continue
    if (missing === 1) {
      const wild = wilds.find((card) => !cards.includes(card))
      if (wild === undefined) continue
      cards.push(wild)
    }
    if (typeof buildMeld('bot', cards) === 'string') continue
    const key = [...cards].sort((a, b) => a - b).join(',')
    if (seen.has(key)) continue
    seen.add(key)
    actions.push({ type: 'meld', melds: [{ cards }] })
  }
  return actions
}

function distance(a: number, b: number): number {
  return Math.min(Math.abs(a - b), Math.abs((a === 1 ? 14 : a) - b), Math.abs(a - (b === 1 ? 14 : b)))
}

function keepValue(card: CardId, hand: CardId[], round: Round, seat: Seat): number {
  if (rankOf(card) === 2) return 100
  const team = teamOf(seat)
  const ownMelds = round.melds[team]
  const enemyMelds = round.melds[1 - team]
  let value = -valueOf(card) / 3
  for (const other of hand) {
    if (other === card || suitOf(other) !== suitOf(card)) continue
    const gap = distance(rankOf(card), rankOf(other))
    value += gap === 1 ? 18 : gap === 2 ? 8 : 0
  }
  if (ownMelds.some((meld) => typeof buildMeld(meld.id, [...meld.cards, card]) !== 'string')) value += 35
  if (enemyMelds.some((meld) => typeof buildMeld(meld.id, [...meld.cards, card]) !== 'string')) value += 24
  return value
}
