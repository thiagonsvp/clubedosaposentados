import { expect, test } from '@playwright/test'
import { cs } from '../tests/helpers.ts'
import { openTable, serverState, start } from './helpers.ts'

test('chat com acentos e lixo ampliado no celular', async ({ browser }) => {
  const { pages: [joao, lucia], tableId } = await openTable(browser, ['João', 'Lúcia', 'Érico', 'Célia'])
  await joao.getByRole('button', { name: 'Chat da mesa' }).click()
  await joao.getByLabel('Mensagem').fill('Olá, Lúcia! ♠')
  await joao.getByRole('button', { name: 'Enviar' }).click()
  await expect(joao.locator('.chat-message')).toContainText('Olá, Lúcia! ♠')
  await joao.getByRole('button', { name: 'Fechar' }).click()
  await lucia.getByRole('button', { name: 'Chat da mesa' }).click()
  await expect(lucia.locator('.chat-message')).toContainText('Olá, Lúcia! ♠')
  await lucia.getByRole('button', { name: 'Fechar' }).click()

  await start(joao)
  const { state } = await serverState(tableId)
  await serverState(tableId, { ...state, match: { ...state.match!, round: { ...state.match!.round, discard: cs('3S 4S 5S 6S 7S 8S') } } })
  await expect(joao.locator('.discard-preview .card')).toHaveCount(5)
  const stock = (await joao.locator('.stock-pile').boundingBox())!
  const discard = (await joao.locator('.discard-pile').boundingBox())!
  const morto = (await joao.locator('.morto-pile').boundingBox())!
  expect(stock.x + stock.width).toBeLessThan(discard.x)
  expect(discard.x + discard.width).toBeLessThan(morto.x)
  expect(discard.width).toBeGreaterThan(stock.width)
  expect(discard.width).toBeGreaterThan(morto.width)
  await joao.screenshot({ path: 'test-results/mesa-liquid-glass.png' })
})
