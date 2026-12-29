import { expect, test } from '@playwright/test'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import { c, cs } from '../tests/helpers.ts'
import { hand, openTable, serverState, start } from './helpers.ts'

test('batida vence a partida, sorteia quem sai e sobe o ranking', async ({ browser }) => {
  const { pages, names, tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda', 'Eva'])
  const [ana, , , , eva] = pages
  await start(ana)
  const { state } = await serverState(tableId)
  const m = state.match!
  const clean = buildMeld('x', cs('AC 2C 3C 4C 5C 6C 7C')) as Meld
  await serverState(tableId, {
    ...state,
    match: {
      ...m, scores: [2900, 1200],
      round: { ...m.round, turn: 0, phase: 'play', mortos: [], mortosTaken: [1, 1], melds: [[clean], []], hands: [cs('9S'), cs('KD'), cs('3D'), cs('4D')] },
    },
  })
  await expect(ana.getByText('Limpa')).toBeVisible()
  await hand(ana).first().click()
  await ana.getByRole('button', { name: 'Jogar carta selecionada no lixo' }).click()
  await expect(ana.getByRole('heading', { name: 'Vocês venceram' })).toBeVisible()
  const revealed = ana.getByRole('region', { name: 'Cartas restantes de todos os jogadores' })
  await expect(revealed.locator('.revealed-hand')).toHaveCount(4)
  await expect(revealed.getByRole('img', { name: 'Rei de ouros' })).toBeVisible()
  await expect(revealed.getByRole('img', { name: '3 de ouros' })).toBeVisible()
  await expect(revealed.getByRole('img', { name: '4 de ouros' })).toBeVisible()
  await expect(revealed.getByText('Sem cartas na mão')).toBeVisible()
  await expect(eva.getByRole('region', { name: 'Cartas restantes de todos os jogadores' }).locator('.revealed-hand')).toHaveCount(4)
  await expect(ana.getByText(/sai desta vez/)).toBeVisible()
  await ana.screenshot({ path: 'test-results/fim.png' })
  await ana.getByRole('button', { name: 'Ver as próximas duplas' }).click()
  await expect(ana.locator('.seats').getByText(names[4])).toBeVisible()
  await expect(ana.locator('.queue li')).toHaveCount(1)
  await ana.screenshot({ path: 'test-results/sala.png' })
  await expect(eva.getByRole('heading', { name: /venceram/ })).toBeVisible()

  await ana.getByRole('link', { name: 'Ranking' }).click()
  await expect(ana.getByRole('row', { name: new RegExp(names[0]) })).toContainText('100%')
  await ana.screenshot({ path: 'test-results/ranking.png' })
})

test('mão de 32 cartas cabe na largura de 360 px e, rolando, todas são tocáveis', async ({ browser }) => {
  const { pages: [ana], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda'])
  await start(ana)
  const { state } = await serverState(tableId)
  const m = state.match!
  const big = [...cs('AS 3S 4S 5S 6S 7S 8S 9S 10S JS QS KS AH 3H 4H 5H 6H 7H 8H 9H 10H JH QH KH 2D 3D 4D 5D 6D 7D 8D'), c('9D')]
  await serverState(tableId, {
    ...state,
    match: {
      ...m, scores: [1620, 980],
      round: {
        ...m.round, turn: 0, phase: 'play', vulnerable: [true, false], discard: cs('KC 4C 9C'), hands: [big, cs('KD'), cs('QD'), cs('JD')],
        melds: [[], [buildMeld('1', cs('4H 5H 6H 7H 8H 9H 10H')) as Meld, buildMeld('2', cs('9C 10C 2S QC')) as Meld]],
      },
    },
  })
  await expect(hand(ana)).toHaveCount(32)
  expect(await ana.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  for (const box of await hand(ana).evaluateAll((els) => els.map((e) => {
    e.scrollIntoView({ block: 'nearest' })
    const r = e.getBoundingClientRect()
    const hit = document.elementFromPoint(r.x + 14, r.y + r.height / 2)
    return { x: r.x, right: r.right, bottom: r.bottom, w: r.width, hit: e.contains(hit) }
  }))) {
    expect(box.w).toBeGreaterThanOrEqual(28)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.right).toBeLessThanOrEqual(360)
    expect(box.bottom).toBeLessThanOrEqual(740)
    expect(box.hit).toBe(true)
  }

  // Vulnerável: separa dois jogos antes de abrir com 75.
  const pick = (name: string) => ana.getByRole('button', { name, exact: true }).click()
  for (const n of ['10 de espadas', 'Valete de espadas', 'Dama de espadas', 'Rei de espadas', 'Ás de espadas']) await pick(n)
  await expect(ana.locator('.floating-actions').getByRole('button', { name: 'Separar jogo' })).toBeInViewport({ ratio: 1 })
  await ana.getByRole('button', { name: 'Separar jogo' }).click()
  await expect(ana.getByRole('button', { name: 'Separar jogo' })).toHaveCount(0)
  const separatedCard = (await ana.locator('.staged .card.mini').first().boundingBox())!
  expect(separatedCard.width).toBeLessThanOrEqual(22)
  expect(separatedCard.height).toBeLessThanOrEqual(32)
  await expect(ana.getByRole('button', { name: 'Baixar (55 de 75)' })).toBeDisabled()
  for (const n of ['Valete de copas', 'Dama de copas', 'Rei de copas']) await pick(n)
  await ana.getByRole('button', { name: 'Separar jogo' }).click()
  await ana.screenshot({ path: 'test-results/mesa-celular.png' })
  await ana.getByRole('button', { name: 'Baixar (85 de 75)' }).click()
  await expect(hand(ana)).toHaveCount(24)
  await pick('9 de espadas')
  await ana.getByRole('button', { name: 'Colocar as cartas escolhidas neste jogo' }).first().click()
  await expect(hand(ana)).toHaveCount(23)
  // Curinga que cabe nas duas pontas: pergunta o lado.
  for (const n of ['5 de copas', '6 de copas', '2 de ouros']) await pick(n)
  await ana.locator('.felt > section').last().click({ position: { x: 10, y: 10 } })
  await ana.getByRole('button', { name: 'Embaixo da sequência' }).click()
  await expect(hand(ana)).toHaveCount(20)
  await ana.setViewportSize({ width: 1280, height: 800 })
  await ana.screenshot({ path: 'test-results/mesa-computador.png' })
})
