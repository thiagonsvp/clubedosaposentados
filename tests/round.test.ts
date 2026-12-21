import { describe, expect, test } from 'vitest'
import type { CardId } from '../supabase/functions/_shared/game/cards.ts'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import {
  type Action, applyAction, dealRound, emptyHandOutcome, type Round, scoreRound, type Seat,
} from '../supabase/functions/_shared/game/round.ts'
import { c, cs, seeded } from './helpers.ts'

const meld = (id: string, names: string) => buildMeld(id, cs(names)) as Meld
const CLEAN = 'AC 2C 3C 4C 5C 6C 7C'
const filler = (n: number): CardId[] => Array.from({ length: n }, (_, i) => c('8D') + i % 6)

/** Mesa mínima para exercitar uma regra; as mãos não precisam somar 104. */
function round(over: Partial<Round> = {}): Round {
  return {
    hands: [cs('4H 5H 6H 9S'), cs('KD QD'), cs('JD 10D'), cs('9D 8D')],
    stock: filler(20), discard: cs('3S 4S'), mortos: [filler(11), filler(11)],
    melds: [[], []], mortosTaken: [0, 0], opened: [false, false], vulnerable: [false, false],
    turn: 0, starter: 0, phase: 'play', soleDiscard: null, finalDiscardTurn: false, nextMeldId: 1, wentOut: null, ...over,
  }
}
function play(r: Round, a: Action, seat: Seat = 0): Round {
  const res = applyAction(r, seat, a)
  if (!res.ok) throw new Error(res.error)
  return res.round
}
function err(r: Round, a: Action, seat: Seat = 0): string | null {
  const res = applyAction(r, seat, a)
  return res.ok ? null : res.error
}
const down = (names: string): Action => ({ type: 'meld', melds: [{ cards: cs(names) }] })
const drop = (name: string): Action => ({ type: 'discard', card: c(name) })
const DRAW: Action = { type: 'draw', from: 'stock' }
const PILE: Action = { type: 'draw', from: 'discard' }

test('distribuição', () => {
  const r = dealRound(2, [true, false], seeded(1))
  expect(r.hands.map((h) => h.length)).toEqual([11, 11, 11, 11])
  expect(r.mortos.map((m) => m.length)).toEqual([11, 11])
  expect([r.stock.length, r.discard.length, r.turn, r.phase]).toEqual([38, 0, 2, 'draw'])
  expect(r.vulnerable).toEqual([true, false])
  expect(new Set([...r.hands.flat(), ...r.mortos.flat(), ...r.stock]).size).toBe(104)
})

describe('a vez', () => {
  test('só joga quem está na vez, comprando antes', () => {
    expect(err(round({ phase: 'draw' }), DRAW, 1)).toBe('NOT_YOUR_TURN')
    expect(err(round({ phase: 'draw' }), drop('9S'))).toBe('WRONG_PHASE')
    expect(err(round({ phase: 'draw' }), down('4H 5H 6H'))).toBe('WRONG_PHASE')
    expect(err(round(), DRAW)).toBe('WRONG_PHASE')
    expect(err(round({ phase: 'over' }), DRAW)).toBe('WRONG_PHASE')
  })
  test('comprar do monte', () => {
    const before = round({ phase: 'draw' })
    const r = play(before, DRAW)
    expect([r.hands[0].length, r.stock.length, r.phase]).toEqual([5, 19, 'play'])
    expect(before.hands[0]).toHaveLength(4)
  })
  test('descartar passa a vez e a volta fecha no quarto', () => {
    const r = play(round(), drop('9S'))
    expect([r.turn, r.phase, r.discard.at(-1)]).toEqual([1, 'draw', c('9S')])
    expect(play(round({ turn: 3 }), drop('9D'), 3).turn).toBe(0)
  })
  test('carta que não está na mão', () => {
    expect(err(round(), drop('KH'))).toBe('CARD_NOT_IN_HAND')
    expect(err(round(), down('4H 5H 7H'))).toBe('CARD_NOT_IN_HAND')
  })
})

test('nenhuma jogada altera o estado recebido', () => {
  const freeze = <T,>(o: T): T => {
    if (o && typeof o === 'object') Object.values(Object.freeze(o)).forEach(freeze)
    return o
  }
  const r = freeze(round({ hands: [cs('4H 5H 6H'), cs('KD'), cs('JD'), cs('9D')], melds: [[meld('x', '7H 8H 9H')], []] }))
  play(r, down('4H 5H 6H'))
  play(r, { type: 'extend', meldId: 'x', cards: cs('6H') })
  play(r, drop('4H'))
  play(freeze(round({ phase: 'draw' })), PILE)
  play(freeze(round({ phase: 'draw' })), DRAW)
})

describe('lixo', () => {
  test('leva tudo', () => {
    const r = play(round({ phase: 'draw' }), PILE)
    expect([r.hands[0].length, r.discard, r.soleDiscard]).toEqual([6, [], null])
  })
  test('vazio não pode', () => expect(err(round({ phase: 'draw', discard: [] }), PILE)).toBe('PILE_EMPTY'))
  test('carta única não volta na mesma vez, mas a gêmea sim', () => {
    const r = play(round({ phase: 'draw', discard: [c('9S', 2)] }), PILE)
    expect(r.soleDiscard).toBe(c('9S', 2))
    expect(err(r, { type: 'discard', card: c('9S', 2) })).toBe('SAME_CARD_BACK')
    expect(play(r, drop('9S')).soleDiscard).toBeNull()
  })
  test('não pode baixar e ficar só com ela', () => {
    const r = play(round({ phase: 'draw', hands: [cs('4H 5H 6H'), cs('KD'), cs('JD'), cs('9D')], discard: cs('9S') }), PILE)
    expect(err(r, down('4H 5H 6H'))).toBe('WOULD_BE_STUCK')
  })
})

describe('baixar', () => {
  test('cria e aumenta jogo da dupla', () => {
    const r = play(round({ hands: [cs('4H 5H 6H 7H 9S KS'), cs('KD'), cs('JD'), cs('9D')] }), down('4H 5H 6H'))
    expect(r.melds[0]).toHaveLength(1)
    expect(r.opened).toEqual([true, false])
    const r2 = play(r, { type: 'extend', meldId: r.melds[0][0].id, cards: cs('7H') })
    expect(r2.melds[0][0].cards).toEqual(cs('4H 5H 6H 7H'))
    expect(r2.hands[0]).toEqual(cs('9S KS'))
  })
  test('não mexe em jogo da outra dupla', () => {
    const r = round({ melds: [[], [meld('x', '7H 8H 9H')]] })
    expect(err(r, { type: 'extend', meldId: 'x', cards: cs('6H') })).toBe('NOT_YOUR_MELD')
  })
  test('o 2 sai do próprio lugar para cobrir uma falta, e volta quando ela chega', () => {
    const r = round({ melds: [[meld('x', '2H 3H 4H 5H')], []], hands: [cs('7H 6H KS QS'), [], [], []] })
    const moved = play(r, { type: 'extend', meldId: 'x', cards: cs('7H') })
    expect(moved.melds[0][0]).toMatchObject({ low: 3, cards: cs('3H 4H 5H 2H 7H'), wildIndex: 3 })
    expect(play(moved, { type: 'extend', meldId: 'x', cards: cs('6H') }).melds[0][0])
      .toMatchObject({ low: 2, cards: cs('2H 3H 4H 5H 6H 7H'), wildIndex: null })
  })
  test('o 2 sai do lugar mesmo sujando uma canastra limpa', () => {
    const r = round({ melds: [[meld('x', '2H 3H 4H 5H 6H 7H 8H')], []], hands: [cs('10H KS QS'), [], [], []] })
    expect(play(r, { type: 'extend', meldId: 'x', cards: cs('10H') }).melds[0][0]).toMatchObject({ low: 3, wildIndex: 6 })
  })
  test('o curinga ainda pode virar natural', () => {
    const r = round({ melds: [[meld('x', '3H 4H 2H 6H')], []], hands: [cs('5H KS QS'), [], [], []] })
    expect(play(r, { type: 'extend', meldId: 'x', cards: cs('5H') }).melds[0][0]).toMatchObject({ low: 2, wildIndex: null })
  })
  test('é tudo ou nada', () => {
    const r = round({ hands: [cs('4H 5H 6H 9S KS JS'), [], [], []] })
    const a: Action = { type: 'meld', melds: [{ cards: cs('4H 5H 6H') }, { cards: cs('9S KS JS') }] }
    expect(err(r, a)).toBe('NOT_SEQUENCE')
    expect(r.melds[0]).toEqual([])
  })
  test('a mesma carta não serve duas vezes', () => {
    const a: Action = { type: 'meld', melds: [{ cards: cs('4H 5H 6H') }, { cards: cs('4H 5H 6H') }] }
    expect(err(round(), a)).toBe('CARD_NOT_IN_HAND')
  })
  test('sem jogos na jogada não vale', () => {
    expect(err(round(), { type: 'meld', melds: [] })).toBe('TOO_SHORT')
    const r = round({ melds: [[meld('x', '7H 8H 9H')], []] })
    expect(err(r, { type: 'extend', meldId: 'x', cards: [] })).toBe('TOO_SHORT')
  })
})

describe('quando a mão pode zerar (tabela 2.7)', () => {
  const one = [filler(11)]
  test.each<[string, Partial<Round>, ReturnType<typeof emptyHandOutcome>]>([
    ['2 mortos', { stock: [] }, { direct: 'morto', discard: 'morto' }],
    ['1 morto, dupla sem morto, monte 3', { mortos: one, mortosTaken: [0, 1], stock: filler(3) }, { direct: 'morto', discard: 'morto' }],
    ['1 morto, dupla já pegou, monte 3', { mortos: one, mortosTaken: [1, 0], stock: filler(3) }, { direct: 'morto', discard: null }],
    ['1 morto, monte 2', { mortos: one, mortosTaken: [0, 1], stock: filler(2) }, { direct: null, discard: null }],
    ['0 mortos com limpa', { mortos: [], mortosTaken: [0, 2], melds: [[meld('x', CLEAN)], []] }, { direct: 'out', discard: 'out' }],
    ['0 mortos sem limpa', { mortos: [], mortosTaken: [1, 1] }, { direct: null, discard: null }],
  ])('%s', (_, over, expected) => expect(emptyHandOutcome(round(over), 0)).toEqual(expected))
})

describe('mortos', () => {
  const three = [cs('4H 5H 6H'), cs('KD'), cs('JD'), cs('9D')]
  test('direto continua a mesma vez', () => {
    const r = play(round({ hands: three }), down('4H 5H 6H'))
    expect([r.hands[0].length, r.mortos.length, r.mortosTaken, r.turn, r.phase, r.stock.length])
      .toEqual([11, 1, [1, 0], 0, 'play', 20])
  })
  test('com descarte passa a vez', () => {
    const r = play(play(round(), down('4H 5H 6H')), drop('9S'))
    expect([r.hands[0].length, r.mortosTaken, r.turn, r.phase]).toEqual([11, [1, 0], 1, 'draw'])
  })
  test('o segundo da mesma dupla só direto', () => {
    const over = { mortos: [filler(11)], mortosTaken: [1, 0] as [number, number] }
    expect(play(round({ ...over, hands: three }), down('4H 5H 6H')).mortosTaken).toEqual([2, 0])
    expect(err(round(over), down('4H 5H 6H'))).toBe('WOULD_BE_STUCK')
    expect(err(round({ ...over, hands: [cs('9S'), [], [], []] }), drop('9S'))).toBe('CANNOT_EMPTY_HAND')
  })
  test('a outra dupla ainda pode pegar o último com descarte', () => {
    const r = round({ mortos: [filler(11)], mortosTaken: [0, 1], hands: [cs('9S'), cs('KD'), [], []] })
    expect(play(r, drop('9S')).mortosTaken).toEqual([1, 1])
  })
})

describe('bater', () => {
  const gone = { mortos: [], mortosTaken: [0, 2] as [number, number] }
  test('não pode com morto na mesa e monte curto', () => {
    const r = round({ mortos: [filler(11)], mortosTaken: [1, 0], stock: filler(2), melds: [[meld('x', CLEAN)], []], hands: [cs('4H 5H 6H'), [], [], []] })
    expect(err(r, down('4H 5H 6H'))).toBe('CANNOT_EMPTY_HAND')
  })
  test('não pode sem canastra limpa', () => {
    expect(err(round({ ...gone, hands: [cs('4H 5H 6H'), [], [], []] }), down('4H 5H 6H'))).toBe('CANNOT_EMPTY_HAND')
  })
  test('direto, com a limpa feita na própria jogada e sem ter pego morto', () => {
    const r = play(round({ ...gone, hands: [cs(CLEAN), cs('KD'), [], []] }), down(CLEAN))
    expect([r.phase, r.wentOut]).toEqual(['over', 0])
  })
  test('com descarte', () => {
    const r = play(round({ ...gone, melds: [[meld('x', CLEAN)], []], hands: [cs('9S'), cs('KD'), [], []] }), drop('9S'))
    expect([r.phase, r.wentOut]).toEqual(['over', 0])
  })
})

describe('vulnerável', () => {
  const v = { vulnerable: [true, false] as [boolean, boolean] }
  const hand = cs('10H JH QH 8S 9S 10S 3D 4D 5D 6D KC KD')
  const base = round({ ...v, hands: [hand, [], [], []] })
  test('menos de 75 não abre', () => {
    const r = round({ ...v, hands: [cs('8H 9H 10H JH QH KH 3S 4S 5S'), [], [], []] })
    expect(err(r, down('8H 9H 10H JH QH KH'))).toBe('NEEDS_75')
  })
  test('vários jogos somam na mesma jogada, e depois não há mínimo', () => {
    const r = play(base, { type: 'meld', melds: [{ cards: cs('10H JH QH') }, { cards: cs('8S 9S 10S') }, { cards: cs('3D 4D 5D') }] })
    expect(r.melds[0].map((m) => m.id)).toEqual(['1', '2', '3'])
    const r2 = round({ ...v, opened: [true, false] })
    expect(err(r2, down('4H 5H 6H'))).toBeNull()
  })
  test('quem não está vulnerável abre com qualquer valor', () => expect(err(round(), down('4H 5H 6H'))).toBeNull())
})

describe('fim do monte', () => {
  test('com morto na mesa, ele vira o monte e o jogo segue', () => {
    const [first, second] = [filler(11), cs('AS KS QS JS')]
    const r = play(play(round({ phase: 'draw', stock: [c('AS')], mortos: [first, second] }), DRAW), drop('9S'))
    expect([r.phase, r.turn, r.stock, r.mortos, r.mortosTaken]).toEqual(['draw', 1, first, [second], [0, 0]])
    const last = play(round({ stock: [], mortos: [second], mortosTaken: [1, 0] }), drop('9S'))
    expect([last.phase, last.stock, last.mortos, last.mortosTaken]).toEqual(['draw', second, [], [1, 0]])
  })
  test('quem pega um morto no descarte deixa o outro virar monte', () => {
    const r = play(round({ stock: [], hands: [cs('9S'), cs('KD'), [], []] }), drop('9S'))
    expect([r.phase, r.hands[0].length, r.stock.length, r.mortos.length, r.mortosTaken]).toEqual(['draw', 11, 11, 0, [1, 0]])
  })
  test('depois que o último morto vira monte já se pode bater', () => {
    const r = round({ mortos: [], mortosTaken: [0, 0], melds: [[meld('x', CLEAN)], []], hands: [cs('9S'), cs('KD'), [], []] })
    expect(play(r, drop('9S')).wentOut).toBe(0)
  })
  test('sem morto, a pessoa seguinte pega o lixo, joga e encerra ao descartar', () => {
    const r = play(round({ phase: 'draw', stock: [c('AS')], mortos: [], hands: [cs('4H 5H 6H 9S'), cs('KD 7D 8D 9D'), cs('JD'), cs('9D')] }), DRAW)
    expect(r.phase).toBe('play')
    const last = play(r, drop('9S'))
    expect([last.phase, last.turn, last.finalDiscardTurn]).toEqual(['draw', 1, true])
    expect(err(last, DRAW, 1)).toBe('PILE_EMPTY')
    const taken = play(last, PILE, 1)
    expect(taken.hands[1]).toContain(c('9S'))
    const used = play(taken, down('7D 8D 9D'), 1)
    expect(used.melds[1]).toHaveLength(1)
    const end = play(used, drop('KD'), 1)
    expect([end.phase, end.wentOut]).toEqual(['over', null])
  })
})

describe('pontos', () => {
  const melds: [Meld[], Meld[]] = [[meld('x', CLEAN)], [meld('y', '8H 9H 10H')]]
  const hands = [[], cs('AS'), cs('3S KS'), cs('2S')]
  test('com batida todos pagam a mão', () => {
    const s = scoreRound(round({ melds, hands, phase: 'over', wentOut: 0, mortosTaken: [1, 1] }))
    expect(s[0]).toEqual({ table: 50, bonus: 200, out: 100, hand: 15, morto: 0, total: 335 })
    expect(s[1]).toEqual({ table: 30, bonus: 0, out: 0, hand: 25, morto: 0, total: 5 })
  })
  test('sem batida ninguém paga', () => {
    const s = scoreRound(round({ melds, hands, phase: 'over', wentOut: null, mortosTaken: [1, 1] }))
    expect([s[0].hand, s[0].total, s[1].hand, s[1].total]).toEqual([0, 250, 0, 30])
  })
  test.each<[number, number, number, number]>([[1, 1, 0, 0], [2, 0, 0, 100], [0, 1, 100, 0], [0, 0, 100, 100]])(
    'mortos %i e %i: a dupla sem morto perde 100', (a, b, x, y) => {
      const s = scoreRound(round({ melds, hands, phase: 'over', wentOut: null, mortosTaken: [a, b] }))
      expect([s[0].morto, s[1].morto, s[0].total, s[1].total]).toEqual([x, y, 250 - x, 30 - y])
    })
})
