import type { MatchView } from '../../supabase/functions/_shared/game/view.ts'
import { HandsReveal, type RevealedPlayer } from '../components/HandsReveal.tsx'
import { ScoreTable } from '../components/ScoreTable.tsx'

export function ResumoRodada({ match, teams, names, players, wentOutName, canContinue, busy, error, onNext }: {
  match: MatchView; teams: readonly [0 | 1, 0 | 1]; names: readonly [string, string]; wentOutName: string | null
  players: RevealedPlayer[]
  canContinue: boolean; busy: boolean; error: string | null; onNext: () => void
}) {
  return (
    <section className="round-over panel" aria-label="Resumo da rodada">
      <h2>{wentOutName ? `${wentOutName} bateu` : 'O monte acabou'}</h2>
      {!wentOutName && <p className="note">Sem batida, ninguém paga as cartas da mão.</p>}
      {match.finalHands && <HandsReveal title="Cartas que ficaram na mão" players={players} compact />}
      <ScoreTable round={match.history.at(-1)!} scores={match.scores} teams={teams} names={names} />
      {error && <p className="error" role="alert">{error}</p>}
      {canContinue
        ? <button className="primary" onClick={onNext} disabled={busy}>Próxima rodada</button>
        : <p className="note">Esperando os jogadores começarem a próxima rodada.</p>}
    </section>
  )
}
