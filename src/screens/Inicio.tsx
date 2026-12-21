import { useEffect, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { call, type Session, setSession } from '../api.ts'

interface MyTable { id: string; phase: 'lobby' | 'playing'; names: string[] }

export function Inicio({ session }: { session: Session }) {
  const [, go] = useLocation()
  const [tables, setTables] = useState<MyTable[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    call<MyTable[]>('myTables').then(setTables, (e: Error) => setError(e.message))
  }, [])

  async function create() {
    setBusy(true)
    try {
      go(`/mesa/${(await call<{ tableId: string }>('createTable')).tableId}`)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  /** Mesmo sem conexão, este aparelho esquece o login. */
  async function logout() {
    setBusy(true)
    await call('logout').catch(() => {})
    setSession(null)
  }

  return (
    <main className="page">
      <header className="page-head">
        <h1>Olá, {session.name}</h1>
        <button className="link" onClick={logout} disabled={busy}>Sair da conta</button>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button className="primary" onClick={create} disabled={busy}>Criar mesa</button>
        <Link href="/ranking" className="button">Ver ranking</Link>
      </div>
      <section>
        <h2>Suas mesas</h2>
        {tables?.length === 0 && <p>Você ainda não está em nenhuma mesa. Crie uma e mande o convite para os amigos.</p>}
        <ul className="table-list">
          {tables?.map((t) => (
            <li key={t.id}>
              <Link href={`/mesa/${t.id}`}>
                <strong>{t.names.join(', ')}</strong>
                <span>{t.phase === 'playing' ? 'Partida em andamento' : 'Na sala de espera'}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}
