import { expect, test } from '@playwright/test'
import { hand, openTable, serverState, start } from './helpers.ts'

test('quatro jogam, um assiste, e ninguém vê carta alheia', async ({ browser }) => {
  const { pages, tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda', 'Eva'])
  const watcher = pages[4]
  const seen: string[] = []
  watcher.on('response', async (r) => { if (r.url().includes('/api')) seen.push(await r.text().catch(() => '')) })
  await start(pages[0])
  await expect(watcher.getByText('Você está assistindo')).toBeVisible()
  await expect(hand(watcher)).toHaveCount(0)

  for (let i = 0; i < 8; i++) {
    const { state } = await serverState(tableId)
    const turn = state.match!.round.turn
    const page = pages[turn]
    await page.getByRole('button', { name: /Comprar do monte/ }).click()
    await expect(hand(page)).toHaveCount(12)
    await hand(page).first().click()
    await page.getByRole('button', { name: 'Jogar carta selecionada no lixo' }).click()
    await expect(hand(page)).toHaveCount(11)
  }

  const { state } = await serverState(tableId)
  expect(state.match!.round.stock).toHaveLength(30)
  await expect(watcher.getByRole('button', { name: 'Ver o lixo, 8 cartas' })).toBeVisible()

  const before = await hand(pages[1]).evaluateAll((els) => els.map((e) => e.getAttribute('data-card')))
  await pages[1].reload()
  await expect(hand(pages[1])).toHaveCount(11)
  expect(await hand(pages[1]).evaluateAll((els) => els.map((e) => e.getAttribute('data-card')))).toEqual(before)

  expect(seen.length).toBeGreaterThan(0)
  for (const h of state.match!.round.hands) for (const text of seen) expect(text).not.toContain(JSON.stringify(h))
  for (const text of seen.filter((t) => t.includes('"match":{'))) expect(JSON.parse(text).data.match.hand).toBeNull()
})
