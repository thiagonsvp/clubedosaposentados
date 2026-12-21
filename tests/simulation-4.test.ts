import { expect, test } from 'vitest'
import { runBatch } from './simulate.ts'

test('75 partidas simuladas, lote 4', { timeout: 60_000 }, () => {
  const stats = runBatch(4000, 75)
  expect(stats.wentOut, 'houve batida').toBeGreaterThan(0)
  expect(stats.stockEnd, 'houve fim por monte vazio').toBeGreaterThan(0)
  expect(stats.secondMorto, 'uma dupla pegou os dois mortos').toBeGreaterThan(0)
})
