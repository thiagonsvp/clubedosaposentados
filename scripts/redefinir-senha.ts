// Uso: DATABASE_URL=... node scripts/redefinir-senha.ts "Nome" "nova senha"
import { resetPin } from '../supabase/functions/_shared/server/auth.ts'
import { postgresDb } from '../supabase/functions/_shared/server/postgres.ts'

const [name, pin] = process.argv.slice(2)
const url = process.env.DATABASE_URL
if (!name || !pin || !url) {
  console.error('Uso: DATABASE_URL=... node scripts/redefinir-senha.ts "Nome" "nova senha"')
  process.exit(1)
}
const db = postgresDb(url, { max: 1 })
try {
  await resetPin(db, name, pin)
  console.log(`Senha de ${name} redefinida.`)
} catch (e) {
  console.error((e as Error).message)
  process.exitCode = 1
} finally {
  await db.close()
}
