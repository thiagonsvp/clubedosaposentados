import type { CardId, RandomInt } from '../supabase/functions/_shared/game/cards.ts'

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

/** c('5H') é o 5 de copas do primeiro baralho; c('5H', 2), o do segundo. */
export function c(name: string, deck: 1 | 2 = 1): CardId {
  const suit = 'SHDC'.indexOf(name.slice(-1))
  const rank = RANKS.indexOf(name.slice(0, -1))
  if (suit < 0 || rank < 0) throw new Error(`carta inválida: ${name}`)
  return (deck - 1) * 52 + suit * 13 + rank
}

/** cs('4H 5H 6H') */
export const cs = (names: string): CardId[] => names.split(' ').map((n) => c(n))

/** Gerador com semente (mulberry32), só para testes. */
export function seeded(seed: number): RandomInt {
  let a = seed >>> 0
  return (max) => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max)
  }
}
