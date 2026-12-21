import { type CardId, rankOf, suitOf, valueOf } from '../supabase/functions/_shared/game/cards.ts'
import type { WildSide } from '../supabase/functions/_shared/game/melds.ts'

/** O que o jogador está montando, antes de mandar a jogada. */
export interface Draft {
  selected: CardId[]
  melds: { cards: CardId[]; side?: WildSide }[]
}
export const EMPTY_DRAFT: Draft = { selected: [], melds: [] }

export function toggle(d: Draft, card: CardId): Draft {
  const selected = d.selected.includes(card) ? d.selected.filter((c) => c !== card) : [...d.selected, card]
  return { ...d, selected }
}

export function stageMeld(d: Draft, side?: WildSide): Draft {
  return { selected: [], melds: [...d.melds, { cards: d.selected, ...(side && { side }) }] }
}

export function draftPoints(d: Draft): number {
  return d.melds.flatMap((m) => m.cards).reduce((sum, card) => sum + valueOf(card), 0)
}

/** Tira o que não está mais na mão. Jogo separado que perdeu carta é desfeito. */
export function reconcile(d: Draft, hand: CardId[]): Draft {
  const has = (card: CardId) => hand.includes(card)
  if (d.selected.every(has) && d.melds.every((m) => m.cards.every(has))) return d
  return { selected: d.selected.filter(has), melds: d.melds.filter((m) => m.cards.every(has)) }
}

export function sortHand(hand: CardId[]): CardId[] {
  const order = (card: CardId) => 'SHDC'.indexOf(suitOf(card)) * 1000 + rankOf(card) * 10 + (card >= 52 ? 1 : 0)
  return [...hand].sort((a, b) => order(a) - order(b))
}
