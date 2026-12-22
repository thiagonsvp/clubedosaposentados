import { expect, test } from '@playwright/test'
import { cs } from '../tests/helpers.ts'
import { openTable, serverState, start } from './helpers.ts'

test('chat com acentos e lixo ampliado no celular', async ({ browser }) => {
  const { pages: [joao, lucia], tableId } = await openTable(browser, ['João', 'Lúcia', 'Érico', 'Célia'])
  await lucia.getByRole('button', { name: 'Chat da mesa' }).click()
  await lucia.getByRole('button', { name: 'Fechar' }).click()
  await lucia.evaluate(() => {
    Object.assign(window, { chatTones: 0 })
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      (window as typeof window & { chatTones: number }).chatTones++
      return start.apply(this, args)
    }
  })
  await joao.getByRole('button', { name: 'Chat da mesa' }).click()
  await joao.getByLabel('Mensagem').fill('Olá, Lúcia! ♠')
  await joao.getByRole('button', { name: 'Enviar' }).click()
  await expect(joao.locator('.chat-message')).toContainText('Olá, Lúcia! ♠')
  await joao.getByRole('button', { name: 'Fechar' }).click()
  await expect(lucia.locator('.lobby .chat-badge')).toHaveText('1')
  await expect(lucia.locator('.lobby-chat-toast')).toContainText('João')
  await expect.poll(() => lucia.evaluate(() => (window as typeof window & { chatTones: number }).chatTones)).toBeGreaterThan(0)
  await lucia.getByRole('button', { name: /^Chat da mesa/ }).click()
  await expect(lucia.locator('.chat-message')).toContainText('Olá, Lúcia! ♠')
  await lucia.getByRole('button', { name: 'Fechar' }).click()
  await expect(lucia.locator('.lobby .chat-badge')).toHaveCount(0)

  await joao.getByRole('button', { name: 'Chat da mesa' }).click()
  await joao.getByLabel('Mensagem').fill('Segunda mensagem')
  await joao.getByRole('button', { name: 'Enviar' }).click()
  await joao.getByRole('button', { name: 'Fechar' }).click()
  await expect(lucia.locator('.lobby .chat-badge')).toHaveText('1')

  await start(joao)
  await expect(lucia.locator('.score-tools .chat-badge')).toHaveText('1')
  await lucia.screenshot({ path: 'test-results/chat-mensagem-nova.png' })
  await lucia.getByRole('button', { name: /^Chat/ }).click()
  await expect(lucia.locator('.chat-message').last()).toContainText('Segunda mensagem')
  await lucia.getByRole('button', { name: 'Fechar' }).click()
  await expect(lucia.locator('.score-tools .chat-badge')).toHaveCount(0)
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
  await expect(joao.locator('.score-pill')).toBeVisible()
  const chatButton = (await joao.getByRole('button', { name: 'Chat', exact: true }).boundingBox())!
  const menuButton = (await joao.getByRole('button', { name: 'Menu' }).boundingBox())!
  expect(Math.abs(chatButton.y - menuButton.y)).toBeLessThan(2)
  const firstCard = (await joao.locator('.hand-card').first().boundingBox())!
  const lastCard = (await joao.locator('.hand-card').last().boundingBox())!
  expect(Math.abs(firstCard.y - lastCard.y)).toBeLessThan(2)
  await joao.screenshot({ path: 'test-results/mesa-liquid-glass.png' })

  await serverState(tableId, { ...state, match: { ...state.match!, scores: [3000, 2500] } })
  await expect(joao.locator('.score-pill')).toContainText('3.000')
  const scoreBox = (await joao.locator('.score-pill').boundingBox())!
  const toolsBox = (await joao.locator('.score-tools').boundingBox())!
  expect(scoreBox.x + scoreBox.width).toBeLessThanOrEqual(toolsBox.x)
})
