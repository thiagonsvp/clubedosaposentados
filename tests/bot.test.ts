import { expect, test } from 'vitest'
import { chooseBotAction } from '../supabase/functions/_shared/game/bot.ts'
import { newMatch } from '../supabase/functions/_shared/game/match.ts'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import { c, cs, seeded } from './helpers.ts'

const match = () => newMatch(seeded(11))

test('pega o lixo quando a carta de cima completa uma sequência', () => {
  const m = match()
  m.round = { ...m.round, turn: 1, phase: 'draw', discard: cs('7S'), hands: [[], cs('5S 6S 9H'), [], []] }
  expect(chooseBotAction(m, 1)).toEqual({ type: 'draw', from: 'discard' })
})

test('abre com dois jogos que juntos alcançam 75 pontos', () => {
  const m = match()
  m.round = {
    ...m.round, turn: 1, phase: 'play', vulnerable: [false, true], opened: [false, false],
    hands: [[], cs('8S 9S 10S JS QS KS AH 2H 3H 9C'), [], []],
  }
  const action = chooseBotAction(m, 1)
  expect(action.type).toBe('meld')
  if (action.type === 'meld') expect(action.melds.length).toBeGreaterThanOrEqual(2)
})

test('preserva a carta que daria sequência ao jogo do adversário', () => {
  const m = match()
  const enemy = buildMeld('e', cs('5C 6C 7C')) as Meld
  m.round = {
    ...m.round, turn: 1, phase: 'play', melds: [[enemy], []],
    hands: [[], cs('8C 5S KC'), [], []],
  }
  expect(chooseBotAction(m, 1)).toEqual({ type: 'discard', card: c('KC') })
})
