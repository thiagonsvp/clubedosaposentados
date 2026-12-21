import { type CardId, rankOf, type Suit, suitOf } from './cards.ts'

export type WildSide = 'low' | 'high'

export interface Meld {
  id: string
  suit: Suit
  /** Posição da primeira carta: 1 = Ás baixo, 14 = Ás alto. */
  low: number
  /** Em ordem de posição. */
  cards: CardId[]
  wildIndex: number | null
}

export type MeldError = 'TOO_SHORT' | 'MIXED_SUITS' | 'NOT_SEQUENCE'

const TOP = 14

/** Tenta encaixar as cartas em `low..low+n-1`; no máximo um 2 cobre uma falta. */
function fit(cards: CardId[], suit: Suit, low: number): Pick<Meld, 'low' | 'cards' | 'wildIndex'> | null {
  const left = [...cards]
  const slots: (CardId | null)[] = []
  let wildIndex: number | null = null
  for (let i = 0; i < cards.length; i++) {
    const rank = low + i === TOP ? 1 : low + i
    const at = left.findIndex((c) => suitOf(c) === suit && rankOf(c) === rank)
    if (at >= 0) {
      slots.push(left.splice(at, 1)[0])
    } else {
      if (wildIndex !== null) return null
      wildIndex = i
      slots.push(null)
    }
  }
  if (wildIndex !== null) {
    if (rankOf(left[0]) !== 2) return null
    slots[wildIndex] = left[0]
  }
  return { low, cards: slots as CardId[], wildIndex }
}

/** Arranjos válidos, do mais baixo ao mais alto; se algum é limpo, só os limpos. */
function arrangements(cards: CardId[]): { suit: Suit; fits: NonNullable<ReturnType<typeof fit>>[] } | MeldError {
  if (cards.length < 3) return 'TOO_SHORT'
  const suits = new Set(cards.filter((c) => rankOf(c) !== 2).map(suitOf))
  if (suits.size > 1) return 'MIXED_SUITS'
  if (suits.size === 0) return 'NOT_SEQUENCE'
  const [suit] = suits
  const fits = []
  for (let low = 1; low + cards.length - 1 <= TOP; low++) {
    const found = fit(cards, suit, low)
    if (found) fits.push(found)
  }
  if (fits.length === 0) return 'NOT_SEQUENCE'
  const clean = fits.filter((f) => f.wildIndex === null)
  return { suit, fits: clean.length ? clean : fits }
}

export function buildMeld(id: string, cards: CardId[], side: WildSide = 'high'): Meld | MeldError {
  const found = arrangements(cards)
  if (typeof found === 'string') return found
  // Janela mais baixa = curinga na ponta de baixo.
  const chosen = side === 'low' ? found.fits[0] : found.fits[found.fits.length - 1]
  return { id, suit: found.suit, ...chosen }
}

/** Onde o curinga pode ficar. Dois itens significam que o jogador escolhe. */
export function wildSides(cards: CardId[]): WildSide[] {
  const found = arrangements(cards)
  if (typeof found === 'string' || found.fits[0].wildIndex === null) return []
  return found.fits.length > 1 ? ['low', 'high'] : ['high']
}

export function isCanasta(meld: Meld): boolean {
  return meld.cards.length >= 7
}

export function isCleanCanasta(meld: Meld): boolean {
  return isCanasta(meld) && meld.wildIndex === null
}

export function meldBonus(meld: Meld): 0 | 100 | 200 | 500 | 1000 {
  if (!isCanasta(meld)) return 0
  if (meld.wildIndex !== null) return 100
  if (meld.cards.length === TOP) return 1000
  // As 13 cartas do naipe: do 2 ao Ás ou do Ás ao Rei, conforme a ponta em que o Ás fica.
  return meld.cards.length === TOP - 1 ? 500 : 200
}
