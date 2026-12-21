import type { RandomInt } from '../game/cards.ts'
import { ApiError, authenticate, login, logout, register } from './auth.ts'
import type { Db } from './db.ts'
import { badRequest, integer, object, parseCommand, text, uuid } from './parse.ts'
import { createTable, myTables, ranking, runCommand, viewTable } from './store.ts'

export interface Deps {
  db: Db
  groupCode: string
  now: () => Date
  rnd: RandomInt
  /** Avisa as outras telas. Se falhar, elas descobrem na próxima busca periódica. */
  notify: (tableId: string, version: number) => Promise<void>
}

// Sem cookies: a autenticação vai no cabeçalho, então qualquer origem pode chamar.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } })

export function createHandler(deps: Deps): (req: Request) => Promise<Response> {
  const { db, groupCode, rnd } = deps

  async function run(req: Request): Promise<unknown> {
    const now = deps.now()
    const body = object(await req.json().catch(() => { throw badRequest() }))

    if (body.op === 'register') {
      const input = { name: text(body.name), pin: text(body.pin), groupCode: text(body.groupCode) }
      return { ...(await register(db, input, { groupCode }, now)), groupCode }
    }
    if (body.op === 'login') {
      return { ...(await login(db, { name: text(body.name), pin: text(body.pin) }, now)), groupCode }
    }

    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '')
    const actor = await authenticate(db, token)
    switch (body.op) {
      case 'logout':
        await logout(db, token)
        return null
      case 'createTable':
        return createTable(db, actor, now)
      case 'myTables':
        return myTables(db, actor)
      case 'ranking':
        return ranking(db)
      case 'view':
        return viewTable(db, uuid(body.tableId), actor, now, rnd)
      case 'command': {
        const input = {
          tableId: uuid(body.tableId),
          version: integer(body.version, 0, 2 ** 31 - 1),
          requestId: uuid(body.requestId),
          cmd: parseCommand(body.cmd, actor.name),
        }
        const { view, changed } = await runCommand(db, input, actor, now, rnd)
        if (changed !== null) await deps.notify(input.tableId, changed).catch((e) => console.warn('aviso não enviado:', e.message))
        return view
      }
    }
    throw badRequest()
  }

  return async (req) => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    try {
      return reply(200, { ok: true, data: await run(req) })
    } catch (e) {
      if (e instanceof ApiError) return reply(e.status, { ok: false, error: { code: e.code, message: e.message } })
      console.error(e)
      return reply(500, { ok: false, error: { code: 'INTERNAL', message: 'Algo deu errado. Tente de novo.' } })
    }
  }
}
