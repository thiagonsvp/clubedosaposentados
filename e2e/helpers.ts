import { type Browser, type Page, expect } from '@playwright/test'
import type { TableState } from '../supabase/functions/_shared/table/table.ts'

const API = 'http://localhost:8788'
export type Row = { state: TableState; version: number }

export async function serverState(tableId: string, state?: TableState): Promise<Row> {
  const res = await fetch(`${API}/__dev/state`, { method: 'POST', body: JSON.stringify({ tableId, state }) })
  return res.json() as Promise<Row>
}

/** Cadastra pela tela, como alguém novo faria. */
async function signUp(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto('/#g=dev')
  await page.getByLabel('Nome').fill(name)
  await page.getByLabel(/^Senha/).fill('1234')
  await page.getByRole('button', { name: 'Criar e entrar' }).click()
  return page
}

/** Página de alguém já cadastrado, com o login salvo no aparelho. */
async function signedIn(browser: Browser, name: string): Promise<Page> {
  const res = await fetch(`${API}/api`, { method: 'POST', body: JSON.stringify({ op: 'register', name, pin: '1234', groupCode: 'dev' }) })
  const { data } = await res.json() as { data: object }
  const context = await browser.newContext()
  await context.addInitScript((session) => {
    if (!localStorage.getItem('buraco.sessao')) localStorage.setItem('buraco.sessao', session)
  }, JSON.stringify(data))
  return context.newPage()
}

/** A primeira pessoa cria a mesa; as outras chegam pelo convite, em ordem. */
export async function openTable(browser: Browser, names: string[]) {
  const suffix = Math.random().toString(36).slice(2, 6)
  const full = names.map((n) => `${n} ${suffix}`)
  const pages = await Promise.all(full.map((name, i) => (i === 0 ? signUp : signedIn)(browser, name)))
  const [owner] = pages
  await owner.getByRole('button', { name: 'Criar mesa' }).click()
  await owner.waitForURL(/\/mesa\//)
  const tableId = new URL(owner.url()).pathname.split('/')[2]
  for (const [i, page] of pages.entries()) {
    if (i === 0) continue
    await page.goto(`/mesa/${tableId}#g=dev`)
    await expect(page.getByText(full[i])).toBeVisible()
  }
  await expect(owner.getByText(full.at(-1)!)).toBeVisible()
  return { pages, names: full, tableId }
}

export async function start(owner: Page) {
  await owner.getByRole('button', { name: 'Começar partida' }).click()
  await expect(owner.getByRole('button', { name: /Comprar do monte/ })).toBeVisible()
}

export const hand = (page: Page) => page.locator('.hand-card')
