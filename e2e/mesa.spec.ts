import { expect, test } from '@playwright/test'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import { cs } from '../tests/helpers.ts'
import { hand, openTable, serverState, start } from './helpers.ts'

test('carta descartada que volta do lixo não vem selecionada; espectador pode sair', async ({ browser }) => {
  const { pages: [ana, , , , eva], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda', 'Eva'])
  await start(ana)
  let { state } = await serverState(tableId)
  const put = (over: object) => {
    state = { ...state, match: { ...state.match!, round: { ...state.match!.round, ...over } } }
    return serverState(tableId, state)
  }
  await put({ turn: 0, phase: 'play', discard: cs('KC 4C'), hands: [cs('5H 9S JD'), cs('KD'), cs('QD'), cs('3D')] })
  await expect(hand(ana)).toHaveCount(3)
  await ana.getByRole('button', { name: '5 de copas' }).click()
  await ana.getByRole('button', { name: 'Descartar' }).click()
  await expect(hand(ana)).toHaveCount(2)
  await put({ turn: 0, phase: 'draw', discard: cs('KC 4C 5H'), hands: [cs('9S JD'), cs('KD'), cs('QD'), cs('3D')] })
  await expect(ana.getByText('Sua vez: compre')).toBeVisible()
  await ana.getByRole('button', { name: 'Ver o lixo, 3 cartas' }).click()
  await ana.getByRole('button', { name: 'Pegar o lixo' }).click()
  await expect(hand(ana)).toHaveCount(5)
  await expect(ana.locator('.hand-card[aria-pressed=true]')).toHaveCount(0)

  await eva.getByRole('button', { name: 'Menu' }).click()
  await eva.getByRole('button', { name: 'Sair da mesa' }).click()
  await expect(eva.getByRole('heading', { name: /Olá, Eva/ })).toBeVisible()
  expect((await serverState(tableId)).state.queue).toEqual([])
})

test('40 cartas em tela baixa: os jogos da mesa continuam visíveis e tocáveis', async ({ browser }) => {
  const { pages: [ana], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda'])
  await start(ana)
  await ana.setViewportSize({ width: 360, height: 560 })
  const { state } = await serverState(tableId)
  const m = state.match!
  const big = [...cs('AS 3S 4S 5S 6S 7S 8S 9S 10S JS QS KS 3D 4D 5D 6D 7D 8D 9D 10D JD QD KD AC 3C 4C 5C 6C 7C 8C 9C 10C JC QC KC'), ...cs('AS 3S 4S 5S 6S').map((x) => x + 52)]
  await serverState(tableId, {
    ...state,
    match: {
      ...m,
      round: {
        ...m.round, turn: 0, phase: 'play', hands: [big, cs('KH'), cs('AH'), cs('QH')],
        melds: [[buildMeld('1', cs('5H 6H 7H')) as Meld], [buildMeld('2', cs('9H 10H JH')) as Meld]],
      },
    },
  })
  await expect(hand(ana)).toHaveCount(40)
  expect((await ana.locator('.felt').boundingBox())!.height).toBeGreaterThanOrEqual(150)
  await expect(ana.getByRole('button', { name: 'Descartar' })).toBeInViewport({ ratio: 1 })
  await hand(ana).last().click()
  await expect(ana.locator('.hand-card[aria-pressed=true]')).toHaveCount(1)
  await ana.screenshot({ path: 'test-results/tela-baixa.png' })
  await ana.getByRole('button', { name: 'Colocar as cartas escolhidas neste jogo' }).click()
  await expect(ana.getByText('precisa ser todo do mesmo naipe')).toBeVisible()
  await expect(ana.getByText('Baixe se quiser e descarte')).toBeVisible()
})
