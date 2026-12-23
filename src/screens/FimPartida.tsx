import { useEffect, useState } from 'react'
import type { TableView } from '../../supabase/functions/_shared/server/store.ts'
import type { MatchResult } from '../../supabase/functions/_shared/table/table.ts'
import { CardFace } from '../components/Card.tsx'
import { points, ScoreTable } from '../components/ScoreTable.tsx'
import { sortHand } from '../selection.ts'

const STEP_MS = 280
const STEPS = 11 // cerca de 3 segundos

export function FimPartida({ view, result, me, onDone }: {
  view: TableView; result: MatchResult; me: string; onDone: () => void
}) {
  const [step, setStep] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? STEPS : 0))
  const { draw } = result
  const drawing = draw !== null && step < STEPS
  useEffect(() => {
    if (!drawing) return
    const timer = setTimeout(() => setStep((s) => s + 1), STEP_MS)
    return () => clearTimeout(timer)
  }, [drawing, step])

  const name = (id: string) => view.members.find((m) => m.id === id)?.name ?? result.names?.[id] ?? 'Quem saiu da mesa'
  const pair = (ids: string[]) => ids.map(name).join(' e ')
  const team = result.scores[0] > result.scores[1] ? 0 : 1
  // Termina destacando quem foi sorteado para sair.
  const lit = draw && (drawing ? draw.candidates[step % 2] : draw.out)

  return (
    <main className="page finish">
      <h1>{result.winners.includes(me) ? 'Vocês venceram' : `${pair(result.winners)} venceram`}</h1>
      <p className="final-score">{points(Math.max(...result.scores))} a {points(Math.min(...result.scores))}</p>
      {draw && (
        <section className="draw" aria-live="polite">
          <h2>{drawing ? 'Sorteando quem sai…' : `${name(draw.out)} sai desta vez`}</h2>
          <div className="row" aria-hidden={drawing}>
            {draw.candidates.map((id) => (
              <span key={id} className={`person ${lit === id ? 'picked' : ''}`}>
                {name(id)}{!drawing && <small>{draw.out === id ? 'vai para a fila' : 'continua'}</small>}
              </span>
            ))}
          </div>
        </section>
      )}
      {result.hands ? (
        <section className="hands-reveal" aria-label="Cartas restantes de todos os jogadores">
          <h2>Cartas na mão ao fim da partida</h2>
          <div className="hands-reveal-grid">
            {[...result.winners, ...result.losers].map((id) => {
              const cards = result.hands?.[id] ?? []
              return <article key={id} className="revealed-hand" aria-label={`Mão de ${name(id)}`}>
                <header><h3>{name(id)}</h3><span>{cards.length} {cards.length === 1 ? 'carta' : 'cartas'}</span></header>
                {cards.length > 0
                  ? <div className="revealed-cards">{sortHand(cards).map((card) => <CardFace key={card} card={card} />)}</div>
                  : <p className="note">Sem cartas na mão</p>}
              </article>
            })}
          </div>
        </section>
      ) : <p className="note">As cartas desta partida não foram registradas.</p>}
      <details>
        <summary>Pontos da última rodada</summary>
        <ScoreTable round={result.history.at(-1)!} scores={result.scores} teams={[team, (1 - team) as 0 | 1]}
          names={[pair(result.winners), pair(result.losers)]} />
      </details>
      <button className="primary" onClick={onDone} disabled={drawing}>Ver as próximas duplas</button>
    </main>
  )
}
