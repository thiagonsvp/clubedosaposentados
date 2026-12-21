import { describe, expect, test } from 'vitest'
import { cryptoRandomInt, rankOf, shuffledDeck, suitOf, valueOf } from '../supabase/functions/_shared/game/cards.ts'
import { c, seeded } from './helpers.ts'

describe('cartas', () => {
  test('o baralho embaralhado tem 104 cartas distintas', () => {
    const deck = shuffledDeck(seeded(1))
    expect(new Set(deck).size).toBe(104)
    expect(Math.min(...deck)).toBe(0)
    expect(Math.max(...deck)).toBe(103)
    expect(deck).not.toEqual([...deck].sort((a, b) => a - b))
  })
  test('naipe e valor valem para os dois baralhos', () => {
    expect([suitOf(c('5H')), rankOf(c('5H'))]).toEqual(['H', 5])
    expect([suitOf(c('KC', 2)), rankOf(c('KC', 2))]).toEqual(['C', 13])
  })
  test.each([['AS', 15], ['2S', 10], ['3S', 5], ['7S', 5], ['8S', 10], ['KS', 10]])('%s vale %i', (n, v) => {
    expect(valueOf(c(n))).toBe(v)
  })
  test('o sorteio criptográfico respeita o limite', () => {
    const seen = new Set(Array.from({ length: 500 }, () => cryptoRandomInt(3)))
    expect([...seen].sort()).toEqual([0, 1, 2])
  })
})
