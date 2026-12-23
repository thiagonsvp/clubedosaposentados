import { useEffect, useState } from 'react'
import type { RankingRow } from '../../supabase/functions/_shared/server/store.ts'
import { call } from '../api.ts'

export function Ranking({ me }: { me: string }) {
  const [rows, setRows] = useState<RankingRow[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    call<RankingRow[]>('ranking').then(setRows, (e: Error) => setError(e.message))
  }, [])

  return (
    <main className="page">
      <header className="page-head">
        <h1>Ranking</h1>
        <button className="link" onClick={() => (history.length > 1 ? history.back() : location.assign('/'))}>Voltar</button>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {rows && (
        <table className="ranking">
          <thead>
            <tr><th scope="col">Lugar</th><th scope="col">Jogador</th><th scope="col">Vitórias</th><th scope="col">Partidas</th><th scope="col">Aproveit.</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.playerId} className={r.playerId === me ? 'me' : ''}>
                {/* Quem tem os mesmos números divide o lugar. */}
                <td>{rows.findIndex((o) => o.wins === r.wins && o.rate === r.rate) + 1}º</td>
                <td>{r.name}</td>
                <td><strong>{r.wins}</strong></td>
                <td>{r.matches}</td>
                <td>{r.matches ? `${Math.round(r.rate * 100)}%` : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="note">Só contam partidas jogadas até o fim por quatro pessoas, sem robôs. Em empate de vitórias, vale o aproveitamento.</p>
    </main>
  )
}
