import { useState } from 'react'
import { Link } from 'wouter'
import { useTable } from '../useTable.ts'
import { FimPartida } from './FimPartida.tsx'
import { Mesa } from './Mesa.tsx'
import { Sala } from './Sala.tsx'

export function MesaRoute({ id, me }: { id: string; me: string }) {
  const table = useTable(id)
  const [seen, setSeen] = useState<string | null>(null)
  const { view, error } = table

  if (table.gone) {
    return (
      <main className="page">
        <h1>Você saiu desta mesa</h1>
        <div className="row">
          <button className="primary" onClick={() => void table.rejoin()}>Entrar de novo</button>
          <Link href="/" className="button">Ir para o início</Link>
        </div>
      </main>
    )
  }
  if (!view) {
    return (
      <main className="page">
        {error ? <><p className="error" role="alert">{error}</p><Link href="/" className="button">Voltar ao início</Link></> : <p role="status">Abrindo a mesa…</p>}
      </main>
    )
  }
  if (view.match) return <Mesa table={table} view={view} match={view.match} />
  const resultKey = view.lastResult && JSON.stringify(view.lastResult)
  if (view.lastResult && resultKey !== seen) {
    return <FimPartida view={view} result={view.lastResult} me={me} onDone={() => setSeen(resultKey)} />
  }
  return <Sala table={table} view={view} me={me} />
}
