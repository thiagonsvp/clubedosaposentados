import type { RoundScore } from '../../supabase/functions/_shared/game/round.ts'

const ROWS: [keyof RoundScore, string][] = [
  ['table', 'Cartas na mesa'], ['bonus', 'Canastras'], ['out', 'Batida'], ['hand', 'Cartas na mão'],
  ['morto', 'Não pegou morto'], ['total', 'Nesta rodada'],
]
export const points = (n: number) => n.toLocaleString('pt-BR', { useGrouping: 'always' } as Intl.NumberFormatOptions)
/** Rodadas gravadas antes da multa do morto não têm esse campo. */
const cell = (key: keyof RoundScore, n = 0) => ((key === 'hand' || key === 'morto') && n > 0 ? '−' : '') + points(n)

/** `teams` diz a ordem das colunas: primeiro a dupla de quem olha. */
export function ScoreTable({ round, scores, teams, names }: {
  round: [RoundScore, RoundScore]; scores: [number, number]; teams: readonly [0 | 1, 0 | 1]; names: readonly [string, string]
}) {
  return (
    <table className="score">
      <thead><tr><td />{teams.map((t, i) => <th key={t} scope="col">{names[i]}</th>)}</tr></thead>
      <tbody>
        {ROWS.map(([key, label]) => (
          <tr key={key} className={`score-row-${key}`}>
            <th scope="row">{label}</th>
            {teams.map((t) => <td key={t}>{cell(key, round[t][key])}</td>)}
          </tr>
        ))}
      </tbody>
      <tfoot><tr><th scope="row">Placar</th>{teams.map((t) => <td key={t}>{points(scores[t])}</td>)}</tr></tfoot>
    </table>
  )
}
