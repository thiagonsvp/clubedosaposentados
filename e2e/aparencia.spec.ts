import { expect, test } from '@playwright/test'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import { cs } from '../tests/helpers.ts'
import { openTable, serverState, start } from './helpers.ts'

test('personalização da mesa e do baralho fica salva no celular', async ({ browser }) => {
  const { pages: [owner], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda'])
  await start(owner)
  const { state } = await serverState(tableId)
  const match = state.match!
  await serverState(tableId, {
    ...state,
    match: {
      ...match,
      lastMove: { seat: 3, text: 'descartou K♣' },
      round: {
        ...match.round, turn: 0, phase: 'draw', discard: cs('9C KC'),
        melds: [
          [buildMeld('1', cs('4S 5S 6S')) as Meld],
          [buildMeld('2', cs('3H 4H 5H 6H 7H 8H 9H')) as Meld],
        ],
      },
    },
  })
  const session = await owner.evaluate(() => localStorage.getItem('buraco.sessao')!)
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await mobile.addInitScript((value) => localStorage.setItem('buraco.sessao', value), session)
  const page = await mobile.newPage()
  await page.goto(`/mesa/${tableId}`)
  await expect(page.locator('.board')).toHaveAttribute('data-table-theme', 'night')
  await expect(page.locator('.board')).toHaveAttribute('data-deck-theme', 'red')
  expect(await page.evaluate(() => window.visualViewport?.scale)).toBeCloseTo(.75, 2)
  expect((await page.locator('.felt .card.mini').first().boundingBox())!.width).toBeGreaterThanOrEqual(45)
  expect((await page.locator('.hand .card').first().boundingBox())!.width).toBeGreaterThanOrEqual(45)
  expect(await page.locator('.hand-scroll').evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  await page.screenshot({ path: 'test-results/mesa-vidro-noturno-baralho-vermelho.png' })
  await page.screenshot({ path: 'test-results/mesa-laterais-verticais.png' })

  const original = (await serverState(tableId)).state.match!.round.hands[0]
  async function setHand(cards: typeof original) {
    const { state: current } = await serverState(tableId)
    await serverState(tableId, { ...current, match: { ...current.match!, round: {
      ...current.match!.round, hands: [cards, ...current.match!.round.hands.slice(1)],
    } } })
  }
  const initialCardWidth = (await page.locator('.hand .card').first().boundingBox())!.width
  const initialStep = (await page.locator('.hand-card').first().boundingBox())!.width
  await setHand(cs('3S 4S 5S 6S 7S 8S 9S 10S JS QS KS 3H 4H 5H 6H 7H 8H 9H'))
  await expect(page.locator('.hand-card')).toHaveCount(18)
  await expect.poll(() => page.evaluate(() => window.visualViewport?.scale)).toBeCloseTo(.75, 2)
  const crowdedCardWidth = (await page.locator('.hand .card').first().boundingBox())!.width
  expect(crowdedCardWidth).toBe(initialCardWidth)
  expect((await page.locator('.hand-card').first().boundingBox())!.width).toBeLessThan(initialStep)
  expect(await page.locator('.hand-scroll').evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  await page.locator('.hand-card').first().click()
  await page.locator('.hand-card').nth(1).click()
  await expect(page.locator('.hand-card[aria-pressed=true]')).toHaveCount(2)
  await setHand(cs('3S 4S 5S 6S 7S'))
  await expect(page.locator('.hand-card')).toHaveCount(5)
  await expect.poll(() => page.evaluate(() => window.visualViewport?.scale)).toBeCloseTo(.75, 2)
  expect((await page.locator('.hand .card').first().boundingBox())!.width).toBe(crowdedCardWidth)
  expect((await page.locator('.hand-card').first().boundingBox())!.width).toBeGreaterThanOrEqual(crowdedCardWidth)
  await setHand(original)
  await expect(page.locator('.hand-card')).toHaveCount(original.length)

  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Personalizar mesa e baralho' }).click()
  await page.screenshot({ path: 'test-results/opcoes-de-aparencia.png' })
  await page.getByRole('button', { name: 'Azul oceano' }).click()
  await page.getByRole('button', { name: 'Azul', exact: true }).click()
  await page.getByRole('button', { name: 'Pronto' }).click()
  await expect(page.locator('.board')).toHaveAttribute('data-table-theme', 'ocean')
  await expect(page.locator('.board')).toHaveAttribute('data-deck-theme', 'blue')
  await page.screenshot({ path: 'test-results/mesa-azul-baralho-azul.png' })

  await page.reload()
  await expect(page.locator('.board')).toHaveAttribute('data-table-theme', 'ocean')
  await expect(page.locator('.board')).toHaveAttribute('data-deck-theme', 'blue')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Personalizar mesa e baralho' }).click()
  await page.getByRole('button', { name: 'Vinho' }).click()
  await page.getByRole('button', { name: 'Dourado' }).click()
  await page.getByRole('button', { name: 'Pronto' }).click()
  await page.screenshot({ path: 'test-results/mesa-vinho-baralho-dourado.png' })
  await mobile.close()
})
