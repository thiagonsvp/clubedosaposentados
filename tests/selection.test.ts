import { describe, expect, test } from 'vitest'
import { type Draft, draftPoints, EMPTY_DRAFT, reconcile, sortHand, stageMeld, toggle } from '../src/selection.ts'
import { c, cs } from './helpers.ts'

test('tocar seleciona e tocar de novo tira', () => {
  const d = toggle(toggle(EMPTY_DRAFT, c('4H')), c('5H'))
  expect(d.selected).toEqual(cs('4H 5H'))
  expect(toggle(d, c('4H')).selected).toEqual(cs('5H'))
})
test('separar um jogo limpa a seleção e guarda o lado do curinga', () => {
  const d = stageMeld({ selected: cs('4H 5H 2S'), melds: [] }, 'low')
  expect(d).toEqual({ selected: [], melds: [{ cards: cs('4H 5H 2S'), side: 'low' }] })
})
test('soma só os jogos separados', () => {
  const d: Draft = { selected: cs('KS'), melds: [{ cards: cs('10H JH QH') }, { cards: cs('3D 4D 5D') }] }
  expect(draftPoints(d)).toBe(45)
})
describe('quando a mão muda', () => {
  const d: Draft = { selected: cs('KS QS'), melds: [{ cards: cs('4H 5H 6H') }, { cards: cs('3D 4D 5D') }] }
  test('carta que saiu some e o jogo incompleto é desfeito', () => {
    expect(reconcile(d, cs('KS 4H 5H 3D 4D 5D'))).toEqual({ selected: cs('KS'), melds: [{ cards: cs('3D 4D 5D') }] })
  })
  test('sem mudança devolve o mesmo rascunho', () => {
    expect(reconcile(d, cs('KS QS 4H 5H 6H 3D 4D 5D'))).toBe(d)
  })
})
test('mão em naipes e em ordem', () => {
  expect(sortHand(cs('KH 3C AS 2H 10D 9S'))).toEqual(cs('AS 9S 2H KH 10D 3C'))
  expect(sortHand([c('5H', 2), c('4H'), c('5H')])).toEqual([c('4H'), c('5H'), c('5H', 2)])
})
