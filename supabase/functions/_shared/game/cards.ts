/** 0..103: dois baralhos de 52, sem coringão. */
export type CardId = number
export type Suit = 'S' | 'H' | 'D' | 'C'
/** Inteiro uniforme em [0, maxExclusive). */
export type RandomInt = (maxExclusive: number) => number

export const DECK_SIZE = 104

export function suitOf(card: CardId): Suit {
  return 'SHDC'[Math.floor((card % 52) / 13)] as Suit
}

/** 1 = Ás, 11 = Valete, 12 = Dama, 13 = Rei. */
export function rankOf(card: CardId): number {
  return (card % 13) + 1
}

export function valueOf(card: CardId): number {
  const rank = rankOf(card)
  if (rank === 1) return 15
  return rank === 2 || rank >= 8 ? 10 : 5
}

export function shuffled<T>(items: readonly T[], rnd: RandomInt): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = rnd(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function shuffledDeck(rnd: RandomInt): CardId[] {
  return shuffled(Array.from({ length: DECK_SIZE }, (_, i) => i), rnd)
}

export const cryptoRandomInt: RandomInt = (maxExclusive) => {
  // Descarta a sobra acima do maior múltiplo, para não haver viés.
  const limit = Math.floor(2 ** 32 / maxExclusive) * maxExclusive
  const buffer = new Uint32Array(1)
  do crypto.getRandomValues(buffer)
  while (buffer[0] >= limit)
  return buffer[0] % maxExclusive
}
