import { type Browser, type Page, expect } from '@playwright/test'
import type { TableState } from '../supabase/functions/_shared/table/table.ts'

const API = 'http://localhost:8788'
export type Row = { state: TableState; version: number }

export async function serverState(tableId: string, state?: TableState): Promise<Row> {
  const res = await fetch(`${API}/__dev/state`, { method: 'POST', body: JSON.stringify({ tableId, state }) })
  return res.json() as Promise<Row>
}

/** Abre uma pessoa em um navegador separado e faz o cadastro pela tela. */
async function person(browser: Browser, name: string, path: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage()
  await page.goto(path)
  await page.getByLabel('Nome').fill(name)
  await page.getByLabel(/^Senha/).fill('1234')
  await page.getByRole('button', { name: 'Criar e entrar' }).click()
  return page
}

/** A primeira pessoa cria a mesa; as outras chegam pelo convite, em ordem. */
export async function openTable(browser: Browser, names: string[]) {
  const suffix = Math.random().toString(36).slice(2, 6)
  const full = names.map((n) => `${n} ${suffix}`)
  const owner = await person(browser, full[0], '/#g=dev')
  await owner.getByRole('button', { name: 'Criar mesa' }).click()
  await owner.waitForURL(/\/mesa\//)
  const tableId = new URL(owner.url()).pathname.split('/')[2]
  const pages = [owner]
  for (const name of full.slice(1)) {
    const page = await person(browser, name, `/mesa/${tableId}#g=dev`)
    await expect(page.getByRole('heading', { name: 'Sala de espera' })).toBeVisible()
    await expect(page.getByText(name)).toBeVisible()
    pages.push(page)
  }
  await expect(owner.getByText(full.at(-1)!)).toBeVisible()
  return { pages, names: full, tableId }
}

export async function start(owner: Page) {
  await owner.getByRole('button', { name: 'Começar partida' }).click()
  await expect(owner.getByRole('button', { name: /Comprar do monte/ })).toBeVisible()
}

export const hand = (page: Page) => page.locator('.hand-card')
