import { expect, test } from '@playwright/test'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import { cs } from '../tests/helpers.ts'
import { hand, serverState } from './helpers.ts'

test('uma pessoa joga com três robôs e conclui a partida', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage()
  const name = `Solo ${Math.random().toString(36).slice(2, 7)}`
  await page.goto('/#g=dev')
  await page.getByLabel('Nome').fill(name)
  await page.getByLabel(/^Senha/).fill('1234')
  await page.getByRole('button', { name: 'Criar e entrar' }).click()
  await page.getByRole('button', { name: 'Criar mesa' }).click()
  await page.waitForURL(/\/mesa\//)
  const tableId = new URL(page.url()).pathname.split('/')[2]

  await page.getByRole('button', { name: 'Completar com robôs' }).click()
  for (const bot of ['Robô 1', 'Robô 2', 'Robô 3']) await expect(page.getByText(bot)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Começar partida' })).toBeEnabled()
  await page.getByRole('button', { name: 'Remover robôs' }).click()
  await expect(page.getByRole('button', { name: 'Começar partida' })).toBeDisabled()
  await page.getByRole('button', { name: 'Completar com robôs' }).click()
  await page.getByRole('button', { name: 'Começar partida' }).click()

  await expect(page.locator('.status')).toContainText('Sua vez', { timeout: 30_000 })
  await page.getByRole('button', { name: /Comprar do monte/ }).click()
  await expect(hand(page)).toHaveCount(12)
  await expect(page.locator('.hand-card.fresh-stock')).toHaveCount(1)
  await expect(page.locator('.fresh-note')).toHaveText('Carta do monte')
  const fresh = page.locator('.hand-card.fresh-stock')
  expect(await fresh.locator('.card').evaluate((card) => getComputedStyle(card).boxShadow)).not.toContain('70, 215, 147')
  await fresh.click()
  await expect(fresh).toHaveAttribute('aria-pressed', 'true')
  expect(await fresh.evaluate((card) => getComputedStyle(card).transform)).toBe('none')
  expect(await fresh.locator('.card').evaluate((card) => getComputedStyle(card).boxShadow)).toContain('41, 185, 122')
  await page.screenshot({ path: 'test-results/carta-selecionada.png' })
  await fresh.click()
  await hand(page).first().click()
  await page.getByRole('button', { name: 'Jogar carta selecionada no lixo' }).click()
  await expect(page.locator('.status')).toContainText(/Robô 1 (comprou|pegou o lixo)/, { timeout: 10_000 })
  await expect(page.locator('.status')).toContainText('Robô 1 descartou', { timeout: 20_000 })
  await expect(page.locator('.status')).toContainText('Sua vez', { timeout: 40_000 })
  await page.getByRole('button', { name: 'Jogadas' }).click()
  await expect(page.getByRole('heading', { name: 'Jogadas recentes' })).toBeVisible()
  await expect(page.locator('.move-list')).toContainText('Robô 1')
  await page.getByRole('button', { name: 'Fechar' }).click()
  expect((await serverState(tableId)).state.match?.round.turn).toBe(0)

  const { state } = await serverState(tableId)
  const match = state.match!
  const clean = buildMeld('1', cs('AC 2C 3C 4C 5C 6C 7C')) as Meld
  await serverState(tableId, {
    ...state,
    match: {
      ...match, scores: [2900, 0],
      round: { ...match.round, turn: 0, phase: 'play', mortos: [], mortosTaken: [1, 1],
        melds: [[clean], []], hands: [cs('9S'), cs('KD'), cs('3D'), cs('4D')] },
    },
  })
  await expect(hand(page)).toHaveCount(1)
  await page.getByRole('button', { name: '9 de espadas' }).click()
  await page.getByRole('button', { name: 'Jogar carta selecionada no lixo' }).click()
  await expect(page.getByRole('heading', { name: 'Vocês venceram' })).toBeVisible()
  const revealed = page.getByRole('region', { name: 'Cartas restantes de todos os jogadores' })
  await expect(revealed.locator('.revealed-hand')).toHaveCount(4)
  for (const card of ['Rei de ouros', '3 de ouros', '4 de ouros']) {
    await expect(revealed.getByRole('img', { name: card })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Ver as próximas duplas' }).click()
  await expect(page.getByRole('heading', { name: 'Sala de espera' })).toBeVisible()
})
