// Servidor local: o mesmo handler de produção sobre um Postgres embutido. Código do grupo: "dev".
import { PGlite } from '@electric-sql/pglite'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { cryptoRandomInt } from '../supabase/functions/_shared/game/cards.ts'
import { pgliteDb } from '../supabase/functions/_shared/server/db.ts'
import { createHandler } from '../supabase/functions/_shared/server/handler.ts'
import { testDb } from '../tests/testdb.ts'

const PORT = Number(process.env.PORT ?? 8787)
const E2E = process.env.E2E === '1'
const PAGE = 'http://localhost:5173/#g=dev'
const DATA = '.dev-data/db'

async function openLocal() {
  mkdirSync(DATA, { recursive: true })
  const pg = await PGlite.create(DATA)
  // Olha o banco, não a pasta: se a primeira vez foi interrompida, termina agora.
  const { rows } = await pg.query("select 1 from pg_tables where schemaname = 'public' and tablename = 'buraco_tables'")
  if (rows.length === 0) await pg.exec(readFileSync('supabase/migrations/0001_init.sql', 'utf8'))
  return pgliteDb(pg)
}

const db = E2E ? (await testDb()).db : await openLocal()
const handler = createHandler({
  db, groupCode: 'dev', now: () => new Date(), rnd: cryptoRandomInt, notify: async () => {},
})

createServer(async (req, res) => {
  // Quem abre este endereço no navegador quer o jogo, não o servidor.
  if (req.method === 'GET') {
    res.writeHead(302, { location: PAGE }).end()
    return
  }
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk)
  const body = Buffer.concat(chunks).toString('utf8')

  // Só nos testes de navegador: lê e, se vier `state`, grava o estado de uma mesa.
  if (E2E && req.url === '/__dev/state') {
    const { tableId, state } = JSON.parse(body)
    if (state) await db.query('update public.buraco_tables set state = $2, version = version + 1 where id = $1', [tableId, state])
    const [row] = await db.query('select state, version from public.buraco_tables where id = $1', [tableId])
    res.setHeader('content-type', 'application/json').end(JSON.stringify(row))
    return
  }

  const response = await handler(new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers: { authorization: req.headers.authorization ?? '' },
    ...(req.method === 'POST' && { body }),
  }))
  res.writeHead(response.status, Object.fromEntries(response.headers)).end(await response.text())
}).listen(PORT, () => console.log(`Servidor ligado. Abra o jogo em ${PAGE}`))
