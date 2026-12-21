import { cryptoRandomInt } from '../_shared/game/cards.ts'
import { createHandler } from '../_shared/server/handler.ts'
import { postgresDb } from '../_shared/server/postgres.ts'

declare const Deno: {
  env: { get(name: string): string | undefined }
  serve(handler: (req: Request) => Promise<Response>): void
}
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

function env(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`Falta a variável ${name}`)
  return value
}

const db = postgresDb(env('SUPABASE_DB_URL'))

Deno.serve(createHandler({
  db,
  groupCode: env('BURACO_GROUP_CODE'),
  now: () => new Date(),
  rnd: cryptoRandomInt,
  // Vai só o número da versão: cada tela busca a própria visão. Não atrasa a resposta de quem jogou.
  notify: async (tableId, version) => {
    const sent = db.query('select realtime.send($1::jsonb, $2, $3, false)', [{ version }, 'versao', `mesa:${tableId}`])
    EdgeRuntime.waitUntil(sent.catch((e) => console.warn('aviso não enviado:', e.message)))
  },
}))
