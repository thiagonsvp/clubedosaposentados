import { type RandomInt, shuffled } from '../game/cards.ts'
import type { Team } from '../game/round.ts'

/** Ids dos jogadores por assento; 0 e 2 são uma dupla, 1 e 3 a outra. */
export type Seats = (string | null)[]

export interface Draw {
  candidates: [string, string]
  out: string
}

/** Quem joga a próxima partida: a dupla vencedora fica e a fila entra. */
export function rotate(seats: Seats, winner: Team, queue: string[], online: Set<string>, rnd: RandomInt):
  { seats: Seats; queue: string[]; draw: Draw | null } {
  const loserSeats = winner === 0 ? [1, 3] : [0, 2]
  const losers = loserSeats.map((s) => seats[s]!) as [string, string]
  const entering = queue.filter((id) => online.has(id)).slice(0, 2)
  if (entering.length === 0) return { seats, queue, draw: null }

  const next = [...seats]
  const waiting = queue.filter((id) => !entering.includes(id))
  if (entering.length === 1) {
    const at = rnd(2)
    next[loserSeats[at]] = entering[0]
    return { seats: next, queue: [...waiting, losers[at]], draw: { candidates: losers, out: losers[at] } }
  }
  next[loserSeats[0]] = entering[0]
  next[loserSeats[1]] = entering[1]
  return { seats: next, queue: [...waiting, ...shuffled(losers, rnd)], draw: null }
}
