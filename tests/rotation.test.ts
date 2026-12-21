import { expect, test } from 'vitest'
import { rotate } from '../supabase/functions/_shared/table/rotation.ts'
import { seeded } from './helpers.ts'

const seats = ['a', 'b', 'c', 'd'] // duplas: a+c e b+d
const on = (...ids: string[]) => new Set([...seats, ...ids])

test('ninguém de fora: tudo igual', () => {
  expect(rotate(seats, 0, [], on(), seeded(1))).toEqual({ seats, queue: [], draw: null })
})
test('um de fora: sorteio entre os derrotados', () => {
  const outs = new Set<string>()
  for (let s = 0; s < 40; s++) {
    const r = rotate(seats, 0, ['e'], on('e'), seeded(s))
    expect(r.draw?.candidates).toEqual(['b', 'd'])
    const out = r.draw!.out
    outs.add(out)
    expect(r.queue).toEqual([out])
    expect(r.seats).toEqual(seats.map((p) => (p === out ? 'e' : p)))
  }
  expect([...outs].sort()).toEqual(['b', 'd'])
})
test('dois ou mais de fora: entram os dois primeiros, os derrotados vão para o fim', () => {
  const orders = new Set<string>()
  for (let s = 0; s < 40; s++) {
    const r = rotate(seats, 1, ['e', 'f', 'g'], on('e', 'f', 'g'), seeded(s))
    expect(r.seats).toEqual(['e', 'b', 'f', 'd'])
    expect(r.draw).toBeNull()
    expect(r.queue[0]).toBe('g')
    orders.add(r.queue.slice(1).join())
  }
  expect([...orders].sort()).toEqual(['a,c', 'c,a'])
})
test('ausentes são pulados e guardam a posição', () => {
  const r = rotate(seats, 0, ['off', 'e'], on('e'), seeded(1))
  expect(r.draw).not.toBeNull()
  expect(r.queue).toEqual(['off', r.draw!.out])
  const r2 = rotate(seats, 0, ['e', 'off', 'f'], on('e', 'f'), seeded(1))
  expect(r2.seats).toEqual(['a', 'e', 'c', 'f'])
  expect(r2.queue[0]).toBe('off')
  expect(rotate(seats, 0, ['off'], on(), seeded(1))).toEqual({ seats, queue: ['off'], draw: null })
})
