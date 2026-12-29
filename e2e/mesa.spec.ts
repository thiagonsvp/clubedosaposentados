import { expect, test } from '@playwright/test'
import { buildMeld, type Meld } from '../supabase/functions/_shared/game/melds.ts'
import { cs } from '../tests/helpers.ts'
import { hand, openTable, serverState, start } from './helpers.ts'

test('toque na área dos jogos baixa cartas e toque no lixo descarta uma carta', async ({ browser }) => {
  const { pages: [ana], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda'])
  await start(ana)
  const { state } = await serverState(tableId)
  const match = state.match!
  await serverState(tableId, {
    ...state,
    match: {
      ...match,
      round: { ...match.round, turn: 0, phase: 'play', discard: cs('9H'),
        hands: [cs('4C 5C 6C 9S 10S'), cs('KD'), cs('QD'), cs('JD')] },
    },
  })
  await expect(hand(ana)).toHaveCount(5)
  await ana.getByRole('button', { name: 'Ver o lixo, 1 cartas' }).click()
  await ana.getByRole('button', { name: 'Fechar' }).click()

  for (const name of ['4 de paus', '5 de paus', '6 de paus']) await ana.getByRole('button', { name }).click()
  await expect(ana.getByRole('button', { name: 'Colocar cartas selecionadas na área Nós' })).toBeVisible()
  await ana.locator('.felt > section').last().click({ position: { x: 130, y: 85 } })
  await expect(hand(ana)).toHaveCount(2)
  expect((await serverState(tableId)).state.match!.round.melds[0]).toHaveLength(1)

  await ana.getByRole('button', { name: '9 de espadas' }).click()
  await ana.getByRole('button', { name: 'Jogar carta selecionada no lixo' }).click()
  await expect(hand(ana)).toHaveCount(1)
  expect((await serverState(tableId)).state.match!.round.discard.at(-1)).toBe(cs('9S')[0])
})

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
  await ana.getByRole('button', { name: 'Jogar carta selecionada no lixo' }).click()
  await expect(hand(ana)).toHaveCount(2)
  await put({ turn: 0, phase: 'draw', discard: cs('KC 4C 5H'), hands: [cs('9S JD'), cs('KD'), cs('QD'), cs('3D')] })
  await expect(ana.getByText('Sua vez: compre')).toBeVisible()
  await ana.getByRole('button', { name: 'Ver o lixo, 3 cartas' }).click()
  await ana.getByRole('button', { name: 'Pegar o lixo' }).click()
  await expect(hand(ana)).toHaveCount(5)
  await expect(ana.locator('.hand-card.fresh-discard')).toHaveCount(3)
  await expect(ana.locator('.fresh-note')).toHaveText('3 cartas do lixo')
  const nextCardIsReadable = await ana.locator('.hand-card.fresh-discard').first().evaluate((card) => {
    const next = card.nextElementSibling
    const index = next?.querySelector('.card-index')
    if (!next || !index) return false
    const rect = index.getBoundingClientRect()
    return next.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))
  })
  expect(nextCardIsReadable).toBe(true)
  await expect(ana.locator('.hand-card[aria-pressed=true]')).toHaveCount(0)
  const pickedFromDiscard = ana.locator('.hand-card.fresh-discard').first()
  await pickedFromDiscard.click()
  await expect(pickedFromDiscard).toHaveAttribute('aria-pressed', 'true')
  expect(await pickedFromDiscard.evaluate((card) => getComputedStyle(card).zIndex)).toBe('auto')
  expect(await pickedFromDiscard.locator('.card').evaluate((card) => getComputedStyle(card).boxShadow)).toContain('41, 185, 122')
  await ana.screenshot({ path: 'test-results/carta-do-lixo-selecionada.png' })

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
  const felt = (await ana.locator('.felt').boundingBox())!
  const left = (await ana.locator('.player.left').boundingBox())!
  const top = (await ana.locator('.player.top').boundingBox())!
  const right = (await ana.locator('.player.right').boundingBox())!
  const middle = (await ana.locator('.table-middle').boundingBox())!
  const piles = (await ana.locator('.table-middle .piles').boundingBox())!
  expect(felt.height).toBeGreaterThanOrEqual(150)
  expect(left.x + left.width).toBeLessThanOrEqual(piles.x)
  expect(right.x).toBeGreaterThanOrEqual(piles.x + piles.width)
  expect(left.y).toBeGreaterThanOrEqual(middle.y)
  expect(right.y + right.height).toBeLessThanOrEqual(middle.y + middle.height)
  for (const side of ['left', 'right']) {
    await expect(ana.locator(`.player.${side} .player-avatar`)).toBeVisible()
    for (const part of ['small', 'strong', 'span']) {
      await expect(ana.locator(`.player.${side} ${part}`)).toHaveCSS('writing-mode', 'horizontal-tb')
    }
  }
  const enemies = (await ana.locator('.felt > section').first().boundingBox())!
  expect(top.y + top.height).toBeLessThanOrEqual(enemies.y)
  expect(enemies.width).toBeGreaterThan(piles.width)
  await expect(ana.locator('.felt > *')).toHaveCount(4)
  await expect(ana.locator('.felt > :nth-child(3) .piles')).toBeVisible()
  expect(await ana.locator('.hand-scroll').evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  await expect(ana.getByRole('button', { name: 'Descartar' })).toHaveCount(0)
  await expect(ana.getByRole('button', { name: 'Baixar jogo' })).toHaveCount(0)
  await expect(ana.locator('.mine-area')).not.toContainText('Descartar')
  await hand(ana).last().click()
  await expect(ana.locator('.hand-card[aria-pressed=true]')).toHaveCount(1)
  await expect(ana.getByRole('button', { name: 'Jogar carta selecionada no lixo' })).toBeInViewport({ ratio: 1 })
  await ana.screenshot({ path: 'test-results/tela-baixa.png' })
  await ana.getByRole('button', { name: 'Colocar as cartas escolhidas neste jogo' }).click()
  await expect(ana.getByText('precisa ser todo do mesmo naipe')).toBeVisible()
  await expect(ana.getByText('Baixe se quiser e descarte')).toBeVisible()

  const session = await ana.evaluate(() => localStorage.getItem('buraco.sessao')!)
  const mobile = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })
  await mobile.addInitScript((value) => localStorage.setItem('buraco.sessao', value), session)
  const mobilePage = await mobile.newPage()
  await mobilePage.goto(`/mesa/${tableId}`)
  await expect(mobilePage.getByRole('button', { name: 'Descartar' })).toHaveCount(0)
  await mobilePage.screenshot({ path: 'test-results/mesa-celular.png' })
  await mobilePage.getByRole('button', { name: 'Menu' }).click()
  await mobilePage.getByRole('button', { name: 'Som: ligado' }).click()
  await mobilePage.reload()
  await mobilePage.getByRole('button', { name: 'Menu' }).click()
  await expect(mobilePage.getByRole('button', { name: 'Som: desligado' })).toBeVisible()
  await mobile.close()
})

test('zoom inicial de 75% no celular', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.goto('/')
  expect(await page.evaluate(() => window.visualViewport?.scale)).toBeCloseTo(.75, 2)
  await context.close()
})

test('canastra limpa mostra as pontas e a suja mantém todas as cartas', async ({ browser }) => {
  const { pages: [ana], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda'])
  await start(ana)
  const { state } = await serverState(tableId)
  const match = state.match!
  await serverState(tableId, { ...state, match: { ...match, round: {
    ...match.round, turn: 0, phase: 'play', opened: [true, false],
    hands: [cs('10H KD'), cs('JD'), cs('QD'), cs('KS')],
    melds: [[
      buildMeld('limpa', cs('3H 4H 5H 6H 7H 8H 9H')) as Meld,
      buildMeld('suja', cs('3C 4C 5C 2S 7C 8C 9C')) as Meld,
    ], []],
  } } })
  const session = await ana.evaluate(() => localStorage.getItem('buraco.sessao')!)
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await mobile.addInitScript((value) => localStorage.setItem('buraco.sessao', value), session)
  const page = await mobile.newPage()
  await page.goto(`/mesa/${tableId}`)
  const clean = page.locator('.meld.clean-collapsed')
  const dirty = page.locator('.meld.canasta:not(.clean-collapsed)')
  await expect(clean.locator('.card')).toHaveCount(2)
  await expect(clean).toContainText('7 cartas')
  await expect(clean.getByRole('img', { name: '3 de copas' })).toBeVisible()
  await expect(clean.getByRole('img', { name: '9 de copas' })).toBeVisible()
  await expect(dirty.locator('.card')).toHaveCount(7)
  expect((await clean.locator('.card').first().boundingBox())!.width)
    .toBe((await dirty.locator('.card').first().boundingBox())!.width)
  await page.screenshot({ path: 'test-results/canastras-celular.png' })
  await page.getByRole('button', { name: '10 de copas' }).click()
  await expect(clean).toHaveAttribute('aria-label', 'Colocar as cartas escolhidas neste jogo')
  await clean.click()
  await expect(clean).toContainText('8 cartas')
  await expect(clean.getByRole('img', { name: '10 de copas' })).toBeVisible()
  await mobile.close()
})

test('mesa com vários jogos ajusta as cartas baixadas sem cortar os painéis', async ({ browser }) => {
  const { pages: [ana], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda'])
  await start(ana)
  const { state } = await serverState(tableId)
  const m = state.match!
  const game = (id: string, cards: string) => buildMeld(id, cs(cards)) as Meld
  await serverState(tableId, { ...state, match: { ...m, round: { ...m.round, turn: 1,
    hands: [cs('8S 6D 8D 10C QC'), cs('KD'), cs('QD'), cs('JD')],
    melds: [
      [game('1', '3H 4H 5H 6H 7H 8H 9H 10H JH QH KH'), game('2', '3S 4S 5S 6S')],
      [game('3', '4H 5H 6H'), game('4', '3C 4C 5C'), game('5', 'JS QS KS'), game('6', '3D 4D 5D')],
    ],
  } } })
  const session = await ana.evaluate(() => localStorage.getItem('buraco.sessao')!)
  const narrow = await browser.newContext({ viewport: { width: 495, height: 910 } })
  await narrow.addInitScript((value) => localStorage.setItem('buraco.sessao', value), session)
  const page = await narrow.newPage()
  await page.goto(`/mesa/${tableId}`)
  await expect(page.locator('.felt > section').first().locator('.meld')).toHaveCount(4)
  await page.screenshot({ path: 'test-results/mesa-cheia-responsiva.png' })
  expect((await page.locator('.hand-card .card').first().boundingBox())!.width).toBe(60)
  for (const section of await page.locator('.felt > section').all()) {
    expect(await section.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
    expect(await section.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)
  }
  const { state: crowdedState } = await serverState(tableId)
  await serverState(tableId, { ...crowdedState, match: { ...crowdedState.match!, round: {
    ...crowdedState.match!.round,
    melds: [
      [...crowdedState.match!.round.melds[0], game('9', '6C 7C 8C')],
      [...crowdedState.match!.round.melds[1], game('7', '3D 4D 5D'), game('8', '6D 7D 8D'),
        game('10', '6H 7H 8H'), game('11', '6S 7S 8S')],
    ],
  } } })
  await page.reload()
  await expect(page.locator('.felt > section').first().locator('.meld')).toHaveCount(8)
  const cards = page.locator('.felt > section').first().locator('.meld').first().locator('.card.mini')
  const first = (await cards.first().boundingBox())!
  const second = (await cards.nth(1).boundingBox())!
  expect(first.width).toBe(48)
  expect(second.x - first.x).toBeLessThan(48)
  await page.screenshot({ path: 'test-results/mesa-muito-cheia.png' })
  for (const section of await page.locator('.felt > section').all()) {
    await section.locator('.meld').last().scrollIntoViewIfNeeded()
    await expect(section.locator('.meld').last()).toBeInViewport({ ratio: 1 })
  }
  await narrow.close()
})

test('jogada faz som de carta e a vez do jogador toca o aviso forte', async ({ browser }) => {
  const { pages: [ana], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda'])
  await start(ana)
  await ana.evaluate(() => {
    const sounds = { cards: 0, turns: 0 }
    Object.assign(window, { sounds })
    const cardStart = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      sounds.cards++
      return cardStart.apply(this, args)
    }
    const toneStart = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (...args) {
      sounds.turns++
      return toneStart.apply(this, args)
    }
  })
  await ana.getByRole('button', { name: 'Menu' }).click()
  await ana.getByRole('button', { name: 'Fechar' }).click()
  const { state } = await serverState(tableId)
  const m = state.match!
  await serverState(tableId, {
    ...state,
    match: { ...m, lastMove: { seat: 0, text: 'descartou uma carta' }, round: { ...m.round, turn: 1, phase: 'draw' } },
  })
  await expect(ana.locator('.status')).toContainText('Vez de Beto')
  await expect.poll(() => ana.evaluate(() => (window as typeof window & { sounds: { cards: number } }).sounds.cards)).toBeGreaterThan(0)

  const { state: next } = await serverState(tableId)
  await serverState(tableId, {
    ...next,
    match: { ...next.match!, lastMove: { seat: 3, text: 'descartou uma carta' }, round: { ...next.match!.round, turn: 0, phase: 'draw' } },
  })
  await expect(ana.locator('.status')).toContainText('Sua vez')
  await expect.poll(() => ana.evaluate(() => (window as typeof window & { sounds: { turns: number } }).sounds.turns)).toBeGreaterThan(0)
})

test('após acabar o monte, a próxima pessoa usa o lixo e encerra ao descartar', async ({ browser }) => {
  const { pages: [ana, beto], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda'])
  await start(ana)
  const { state } = await serverState(tableId)
  const m = state.match!
  await serverState(tableId, {
    ...state,
    match: {
      ...m,
      round: {
        ...m.round, stock: [], mortos: [], turn: 0, phase: 'play', finalDiscardTurn: false,
        hands: [cs('9S 8S'), cs('KD 7D 8D 9D'), cs('JD'), cs('QD')], discard: cs('3S'),
      },
    },
  })
  await expect(hand(ana)).toHaveCount(2)
  await ana.getByRole('button', { name: '9 de espadas' }).click()
  await ana.getByRole('button', { name: 'Jogar carta selecionada no lixo' }).click()
  await expect(beto.locator('.status')).toContainText('Última vez: pegue o lixo')
  await expect(beto.getByRole('button', { name: /Comprar do monte/ })).toBeDisabled()
  await beto.getByRole('button', { name: /Ver o lixo/ }).click()
  await beto.getByRole('button', { name: 'Pegar o lixo' }).click()
  for (const rank of [7, 8, 9]) await beto.getByRole('button', { name: `${rank} de ouros` }).click()
  await beto.getByRole('button', { name: 'Colocar cartas selecionadas na área Nós' }).click()
  await expect(beto.locator('.status')).toContainText('Última vez: baixe se quiser')
  await beto.getByRole('button', { name: 'Rei de ouros' }).click()
  await beto.getByRole('button', { name: 'Jogar carta selecionada no lixo' }).click()
  await expect(beto.getByRole('heading', { name: 'O monte acabou' })).toBeVisible()
  const revealed = beto.getByRole('region', { name: 'Cartas restantes de todos os jogadores' })
  await expect(revealed.locator('.revealed-hand')).toHaveCount(4)
  await expect(revealed.getByRole('img', { name: '8 de espadas' })).toBeVisible()
  await expect(revealed.getByRole('img', { name: 'Valete de ouros' })).toBeVisible()
  await expect(revealed.getByRole('img', { name: 'Dama de ouros' })).toBeVisible()
  const handRow = beto.locator('.round-over .score-row-hand')
  await expect(handRow).toHaveCSS('display', 'table-row')
  const tableCells = await beto.locator('.round-over .score-row-table td').all()
  const handCells = await handRow.locator('td').all()
  for (let i = 0; i < 2; i++) {
    const tableCell = (await tableCells[i].boundingBox())!
    const handCell = (await handCells[i].boundingBox())!
    expect(handCell.x).toBeCloseTo(tableCell.x, 1)
  }
  await beto.screenshot({ path: 'test-results/resumo-alinhado.png' })
  expect((await serverState(tableId)).state.match?.status).toBe('round_over')
})

test('batida que encerra só a rodada revela as quatro mãos', async ({ browser }) => {
  const { pages: [ana], tableId } = await openTable(browser, ['Ana', 'Beto', 'Caio', 'Duda'])
  await start(ana)
  const { state } = await serverState(tableId)
  const match = state.match!
  const clean = buildMeld('batida', cs('AC 2C 3C 4C 5C 6C 7C')) as Meld
  await serverState(tableId, { ...state, match: { ...match, round: {
    ...match.round, turn: 0, phase: 'play', mortos: [], mortosTaken: [1, 1], melds: [[clean], []],
    hands: [cs('9S'), cs('KD'), cs('3D'), cs('4D')],
  } } })
  await expect(hand(ana)).toHaveCount(1)
  await hand(ana).first().click()
  await ana.getByRole('button', { name: 'Jogar carta selecionada no lixo' }).click()
  await expect(ana.getByRole('heading', { name: /bateu/ })).toBeVisible()
  const revealed = ana.getByRole('region', { name: 'Cartas restantes de todos os jogadores' })
  await expect(revealed.locator('.revealed-hand')).toHaveCount(4)
  for (const card of ['Rei de ouros', '3 de ouros', '4 de ouros']) {
    await expect(revealed.getByRole('img', { name: card })).toBeVisible()
  }
  await expect(revealed.getByText('Sem cartas na mão')).toBeVisible()
  expect((await serverState(tableId)).state.match?.status).toBe('round_over')
})
