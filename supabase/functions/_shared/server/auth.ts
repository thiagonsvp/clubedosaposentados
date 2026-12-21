import type { Db, Sql } from './db.ts'

export class ApiError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

export interface Session {
  token: string
  playerId: string
  name: string
}

const MAX_FAILURES = 5
const LOCK_MS = 15 * 60_000
const ITERATIONS = 210_000
const encoder = new TextEncoder()

const toHex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16))
const randomHex = (size: number) => toHex(crypto.getRandomValues(new Uint8Array(size)))

async function derive(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt, iterations }, key, 256)
  return toHex(new Uint8Array(bits))
}

async function hashPin(pin: string): Promise<string> {
  const salt = randomHex(16)
  return `${ITERATIONS}$${salt}$${await derive(pin, fromHex(salt), ITERATIONS)}`
}

async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [iterations, salt, hash] = stored.split('$')
  const actual = await derive(pin, fromHex(salt), Number(iterations))
  let diff = actual.length ^ hash.length
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ hash.charCodeAt(i)
  return diff === 0
}

async function sha256(text: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))))
}

const cleanName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ')
const nameKey = (name: string) => cleanName(name).toLowerCase()

function checkPin(pin: string) {
  if (pin.length < 4) throw new ApiError('PIN_TOO_SHORT', 'A senha precisa de pelo menos 4 caracteres.')
  if (pin.length > 100) throw new ApiError('PIN_TOO_LONG', 'Essa senha é longa demais.')
}

async function openSession(sql: Sql, playerId: string, name: string): Promise<Session> {
  const token = randomHex(32)
  await sql.query('insert into public.buraco_sessions (token_hash, player_id) values ($1, $2)', [await sha256(token), playerId])
  return { token, playerId, name }
}

export async function register(
  db: Db, input: { name: string; pin: string; groupCode: string }, env: { groupCode: string }, now: Date,
): Promise<Session> {
  if (!env.groupCode || (await sha256(input.groupCode)) !== (await sha256(env.groupCode))) {
    throw new ApiError('BAD_GROUP_CODE', 'O código do grupo não confere. Peça um novo link de convite.', 403)
  }
  const name = cleanName(input.name)
  if (name.length < 2 || name.length > 20) throw new ApiError('BAD_NAME', 'O nome precisa ter de 2 a 20 caracteres.')
  checkPin(input.pin)
  const [player] = await db.query<{ id: string }>(
    `insert into public.buraco_players (name, name_key, pin_hash, created_at) values ($1, $2, $3, $4)
     on conflict (name_key) do nothing returning id`,
    [name, nameKey(name), await hashPin(input.pin), now])
  if (!player) throw new ApiError('NAME_TAKEN', 'Esse nome já está em uso. Se é você, toque em Entrar.', 409)
  return openSession(db, player.id, name)
}

let decoy: Promise<string> | undefined

export async function login(db: Db, input: { name: string; pin: string }, now: Date): Promise<Session> {
  const wrong = () => new ApiError('BAD_LOGIN', 'Nome ou senha incorretos.', 401)
  const [player] = await db.query<{ id: string; name: string; pin_hash: string; locked_until: Date | null }>(
    'select id, name, pin_hash, locked_until from public.buraco_players where name_key = $1', [nameKey(input.name)])
  if (!player) {
    // Gasta o mesmo tempo, para não revelar quais nomes existem.
    await verifyPin(input.pin, await (decoy ??= hashPin('decoy')))
    throw wrong()
  }
  if (player.locked_until && player.locked_until > now) {
    throw new ApiError('LOCKED', 'Muitas tentativas erradas. Tente de novo em 15 minutos.', 429)
  }
  if (!(await verifyPin(input.pin, player.pin_hash))) {
    await db.query(
      `update public.buraco_players p set
         failed_attempts = n.failures,
         locked_until = case when n.failures >= $3 then $4::timestamptz end
       from (select id, case when locked_until is null then failed_attempts else 0 end + 1 as failures
             from public.buraco_players where id = $1 and (locked_until is null or locked_until <= $2::timestamptz) for update) n
       where p.id = n.id`,
      [player.id, now, MAX_FAILURES, new Date(now.getTime() + LOCK_MS)])
    throw wrong()
  }
  await db.query('update public.buraco_players set failed_attempts = 0, locked_until = null where id = $1', [player.id])
  return openSession(db, player.id, player.name)
}

export async function authenticate(db: Db, token: string): Promise<{ playerId: string; name: string }> {
  const [row] = token
    ? await db.query<{ playerId: string; name: string }>(
      `select p.id as "playerId", p.name from public.buraco_sessions s join public.buraco_players p on p.id = s.player_id
       where s.token_hash = $1 and s.created_at > now() - interval '180 days'`, [await sha256(token)])
    : []
  if (!row) throw new ApiError('UNAUTHENTICATED', 'Entre de novo para continuar.', 401)
  return row
}

export async function logout(db: Db, token: string): Promise<void> {
  await db.query('delete from public.buraco_sessions where token_hash = $1', [await sha256(token)])
}

export async function resetPin(db: Db, name: string, pin: string): Promise<void> {
  checkPin(pin)
  const hash = await hashPin(pin)
  await db.tx(async (sql) => {
    const [player] = await sql.query<{ id: string }>(
      `update public.buraco_players set pin_hash = $2, failed_attempts = 0, locked_until = null
       where name_key = $1 returning id`, [nameKey(name), hash])
    if (!player) throw new ApiError('NOT_FOUND', `Ninguém com o nome "${name}".`, 404)
    await sql.query('delete from public.buraco_sessions where player_id = $1', [player.id])
  })
}
