import { describe, expect, test } from 'vitest'
import { buildMeld, isCleanCanasta, meldBonus, wildSides, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import { c, cs } from './helpers.ts'

const ok = (names: string, side?: 'low' | 'high'): Meld => {
  const m = buildMeld('m', cs(names), side)
  if (typeof m === 'string') throw new Error(m)
  return m
}
const FULL = '2H 3H 4H 5H 6H 7H 8H 9H 10H JH QH KH'

describe('jogos', () => {
  test('ordena a sequência', () => {
    expect(ok('6H 4H 5H')).toEqual({ id: 'm', suit: 'H', low: 4, cards: cs('4H 5H 6H'), wildIndex: null })
  })
  test.each([
    ['4H 5H', 'TOO_SHORT'],
    ['4H 5H 6S', 'MIXED_SUITS'],
    ['KH AH 2H 3H', 'NOT_SEQUENCE'],
    ['4H 2S 2C 7H', 'NOT_SEQUENCE'],
    ['2S 2H 2C', 'NOT_SEQUENCE'],
    ['4H 6H 8H', 'NOT_SEQUENCE'],
  ])('%s dá %s', (names, error) => expect(buildMeld('m', cs(names))).toBe(error))
  test('trinca não vale', () => {
    expect(buildMeld('m', [c('7H'), c('7H', 2), c('8H')])).toBe('NOT_SEQUENCE')
    expect(buildMeld('m', cs('7H 7S 7D'))).toBe('MIXED_SUITS')
  })
  test('Ás baixo e Ás alto', () => {
    expect(ok('AH 2H 3H')).toMatchObject({ low: 1, wildIndex: null })
    expect(ok('QH KH AH')).toMatchObject({ low: 12, wildIndex: null })
  })
  test('curinga no meio', () => {
    expect(ok('4H 2S 6H')).toMatchObject({ low: 4, wildIndex: 1, cards: cs('4H 2S 6H') })
    expect(wildSides(cs('4H 2S 6H'))).toHaveLength(1)
  })
  test('curinga na ponta: o jogador escolhe', () => {
    expect(ok('4H 5H 2S', 'low')).toMatchObject({ low: 3, wildIndex: 0 })
    expect(ok('4H 5H 2S', 'high')).toMatchObject({ low: 4, wildIndex: 2 })
    expect(wildSides(cs('4H 5H 2S'))).toEqual(['low', 'high'])
  })
  test('2 natural convive com um curinga', () => {
    expect(ok('2H 3H 2S 5H')).toMatchObject({ low: 2, wildIndex: 2 })
  })
  test('2 do naipe na própria posição não suja', () => {
    expect(ok('2H 3H 4H 5H')).toMatchObject({ low: 2, wildIndex: null })
  })
  test('curinga substituído vai para uma ponta à escolha', () => {
    expect(wildSides(cs('4H 5H 6H 2S'))).toEqual(['low', 'high'])
  })
  test('perto do Rei e do Ás só há uma ponta livre', () => {
    expect(ok('QH KH AH 2S', 'high')).toMatchObject({ low: 11, wildIndex: 0 })
    expect(wildSides(cs('QH KH AH 2S'))).toHaveLength(1)
  })
  test('sem curinga não há o que escolher', () => expect(wildSides(cs('4H 5H 6H'))).toEqual([]))
  test('bônus das canastras', () => {
    expect(meldBonus(ok('3H 4H 5H 6H 7H 8H'))).toBe(0)
    expect(meldBonus(ok('3H 4H 5H 6H 7H 8H 9H'))).toBe(200)
    expect(meldBonus(ok('3H 4H 5H 2S 7H 8H 9H'))).toBe(100)
    const aces = [c('AH'), c('AH', 2)]
    const clean = buildMeld('m', [...cs(FULL), ...aces]) as Meld
    expect([clean.low, clean.cards.length, meldBonus(clean)]).toEqual([1, 14, 1000])
    const dirty = buildMeld('m', [...cs(FULL.replace('9H', '2S')), ...aces]) as Meld
    expect(meldBonus(dirty)).toBe(100)
  })
  test('só a limpa conta como limpa', () => {
    expect(isCleanCanasta(ok('3H 4H 5H 6H 7H 8H 9H'))).toBe(true)
    expect(isCleanCanasta(ok('3H 4H 5H 2S 7H 8H 9H'))).toBe(false)
    expect(isCleanCanasta(ok('3H 4H 5H'))).toBe(false)
  })
})

describe('sequência limpa de Ás a 2', () => {
  const bonus = (names: string) => { const m = ok(names); return [m.low, m.cards.length, meldBonus(m)] }
  test('com as 13 cartas vale 500', () => {
    expect(bonus(`${FULL} AH`)).toEqual([2, 13, 500])
    expect(meldBonus(ok(`${FULL} AH`, 'low'))).toBe(500)
  })
  test('com 12 cartas continua 200', () => {
    expect(bonus(FULL)).toEqual([2, 12, 200])
    expect(bonus('3H 4H 5H 6H 7H 8H 9H 10H JH QH KH AH')).toEqual([3, 12, 200])
  })
  test('com curinga vale 100', () => {
    expect(bonus(`${FULL.replace('9H', '2S')} AH`)[2]).toBe(100)
  })
})
