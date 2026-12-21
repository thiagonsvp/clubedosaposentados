import { PGlite } from '@electric-sql/pglite'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { type Db, pgliteDb } from '../supabase/functions/_shared/server/db.ts'

const migration = readFileSync('supabase/migrations/0001_init.sql', 'utf8')
const snapshot = `.dev-data/schema-${createHash('sha256').update(migration).digest('hex').slice(0, 16)}.tar`

/** Criar um Postgres do zero leva segundos; restaurar a cópia já migrada é rápido. */
export async function prepareSnapshot(): Promise<void> {
  if (existsSync(snapshot)) return
  const pg = await PGlite.create()
  await pg.exec(migration)
  const dump = await pg.dumpDataDir('none')
  await pg.close()
  mkdirSync('.dev-data', { recursive: true })
  const partial = `${snapshot}.${process.pid}`
  writeFileSync(partial, new Uint8Array(await dump.arrayBuffer()))
  renameSync(partial, snapshot)
}

export async function testDb(): Promise<{ db: Db; pg: PGlite }> {
  await prepareSnapshot()
  const pg = await PGlite.create({ loadDataDir: new Blob([readFileSync(snapshot)]) })
  return { db: pgliteDb(pg), pg }
}
