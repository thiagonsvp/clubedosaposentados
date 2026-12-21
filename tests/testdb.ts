import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { type Db, pgliteDb } from '../supabase/functions/_shared/server/db.ts'

export const MIGRATION = readFileSync('supabase/migrations/0001_init.sql', 'utf8')

export async function testDb(): Promise<{ db: Db; pg: PGlite }> {
  const pg = await PGlite.create()
  await pg.exec(MIGRATION)
  return { db: pgliteDb(pg), pg }
}
