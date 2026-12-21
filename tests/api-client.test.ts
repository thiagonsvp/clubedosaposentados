import { beforeEach, describe, expect, test } from 'vitest'
import { ApiClientError, createCall } from '../src/api.ts'
import { createTableSync } from '../src/tableSync.ts'
import type { TableView } from '../supabase/functions/_shared/server/store.ts'

const view = (version: number, extra: Partial<TableView> = {}) => ({ version, members: [], ...extra }) as unknown as TableView
type Reply = object | Error
let sent: any[]
/** Responde em ordem; Error simula a rede fora do ar. */
function server(...replies: Reply[]) {
  sent = []
  return async (op: string, body: object = {}) => {
    sent.push({ op, ...body })
    const r = replies.shift()
    if (r instanceof Error) throw r
    return r as never
  }
}
const offline = () => new ApiClientError('NETWORK', 'Sem conexão.')

describe('sincronização da mesa', () => {
  beforeEach(() => { sent = [] })
  test('rede ruim: repete uma vez com o mesmo pedido', async () => {
    const s = createTableSync('t', server(view(3), offline(), view(4)))
    await s.refresh()
    expect(await s.send({ type: 'start' })).toBe(true)
    expect(sent.slice(1).map((x) => x.version)).toEqual([3, 3])
    expect(sent[1].requestId).toBe(sent[2].requestId)
    expect(s.get().view?.version).toBe(4)
  })
  test('duas falhas de rede: avisa e libera a tela', async () => {
    const s = createTableSync('t', server(view(3), offline(), offline()))
    await s.refresh()
    expect(await s.send({ type: 'start' })).toBe(false)
    expect(s.get()).toMatchObject({ error: 'Sem conexão.', busy: false })
  })
  test('tela velha: busca a mesa atual e não repete a jogada', async () => {
    const s = createTableSync('t', server(view(3), new ApiClientError('STALE_VERSION', 'A mesa mudou.'), view(5)))
    await s.refresh()
    expect(await s.send({ type: 'start' })).toBe(false)
    expect(sent.map((x) => x.op)).toEqual(['view', 'command', 'view'])
    expect(s.get()).toMatchObject({ error: 'A mesa mudou.', view: { version: 5 } })
  })
  test('resposta atrasada não volta a tela no tempo', async () => {
    const s = createTableSync('t', server(view(5), view(4), view(5, { queue: ['x'] })))
    await s.refresh()
    await s.refresh()
    expect(s.get().view?.version).toBe(5)
    await s.refresh()
    expect(s.get().view?.queue).toEqual(['x'])
  })
  test('quem chega pelo convite entra na mesa sozinho', async () => {
    const s = createTableSync('t', server(new ApiClientError('NOT_MEMBER', ''), view(2)))
    await s.refresh()
    expect(sent[1]).toMatchObject({ op: 'command', cmd: { type: 'join' } })
    expect(s.get()).toMatchObject({ view: { version: 2 }, error: null })
  })
  test('toque duplo: a segunda jogada é ignorada enquanto a primeira não volta', async () => {
    const s = createTableSync('t', server(view(3), view(4)))
    await s.refresh()
    const results = await Promise.all([s.send({ type: 'start' }), s.send({ type: 'start' })])
    expect(results).toEqual([true, false])
    expect(sent).toHaveLength(2)
  })
  test('depois de sair, uma busca atrasada não faz entrar de novo', async () => {
    const s = createTableSync('t', server(view(3), null as never, new ApiClientError('NOT_MEMBER', '')))
    await s.refresh()
    await s.send({ type: 'leave' })
    await s.refresh()
    expect(sent.map((x) => x.op)).toEqual(['view', 'command'])
  })
})

describe('sair em outro aparelho', () => {
  test('a tela que ficou aberta não entra de novo sozinha; só se a pessoa pedir', async () => {
    const s = createTableSync('t', server(view(3), new ApiClientError('NOT_MEMBER', ''), view(6)))
    await s.refresh()
    await s.refresh()
    await s.refresh()
    expect(sent.map((x) => x.op)).toEqual(['view', 'view'])
    expect(s.get().gone).toBe(true)
    await s.rejoin()
    expect(sent[2]).toMatchObject({ op: 'command', cmd: { type: 'join' } })
    expect(s.get()).toMatchObject({ gone: false, view: { version: 6 } })
  })
})

describe('avisos de erro', () => {
  test('erro ao buscar some quando a busca seguinte funciona', async () => {
    const s = createTableSync('t', server(offline(), view(3), new ApiClientError('INTERNAL', 'Algo deu errado.'), view(3)))
    await s.refresh()
    expect(s.get().error).toBe('Sem conexão.')
    await s.refresh()
    expect(s.get().error).toBeNull()
    await s.refresh()
    expect(s.get().error).toBe('Algo deu errado.')
    await s.refresh()
    expect(s.get().error).toBeNull()
  })
  test('erro de jogada fica até a mesa mudar', async () => {
    const s = createTableSync('t', server(view(3), new ApiClientError('NEEDS_75', 'Faltam pontos.'), view(3), view(4)))
    await s.refresh()
    await s.send({ type: 'start' })
    await s.refresh()
    expect(s.get().error).toBe('Faltam pontos.')
    await s.refresh()
    expect(s.get().error).toBeNull()
  })
  test('dois tocam em Próxima rodada juntos: o segundo não vê erro', async () => {
    const s = createTableSync('t', server(view(3), new ApiClientError('STALE_VERSION', 'A mesa mudou.'), view(4)))
    await s.refresh()
    expect(await s.send({ type: 'play', action: { type: 'next_round' } })).toBe(true)
    expect(s.get()).toMatchObject({ error: null, view: { version: 4 } })
  })
})

describe('chamada à API', () => {
  const reply = (status: number, body: object) => async () => new Response(JSON.stringify(body), { status })
  test('devolve os dados e manda o token', async () => {
    let auth: string | null = null
    const call = createCall(async (_, init) => {
      auth = new Headers(init?.headers).get('authorization')
      return new Response('{"ok":true,"data":[1]}')
    }, () => 'tok', () => {})
    expect(await call('ranking')).toEqual([1])
    expect(auth).toBe('Bearer tok')
  })
  test('401 com sessão encerra o login; senha errada não', async () => {
    let expired = 0
    const body = (code: string) => ({ ok: false, error: { code, message: 'm' } })
    await expect(createCall(reply(401, body('UNAUTHENTICATED')), () => 't', () => expired++)('view')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    expect(expired).toBe(1)
    await expect(createCall(reply(401, body('BAD_LOGIN')), () => null, () => expired++)('login')).rejects.toMatchObject({ code: 'BAD_LOGIN' })
    expect(expired).toBe(1)
  })
  test('rede fora e resposta ilegível viram NETWORK', async () => {
    await expect(createCall(async () => { throw new TypeError('x') }, () => null, () => {})('x')).rejects.toMatchObject({ code: 'NETWORK' })
    await expect(createCall(async () => new Response('<html>'), () => null, () => {})('x')).rejects.toMatchObject({ code: 'NETWORK' })
  })
})
