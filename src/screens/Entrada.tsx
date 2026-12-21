import { type FormEvent, useState } from 'react'
import { call, type Session, setSession } from '../api.ts'
import { CardFace } from '../components/Card.tsx'

const INVITE = 'buraco.convite'
/** O código vem no fim do link (#g=...), que o navegador não envia a servidor nenhum. */
function inviteCode(): string {
  const fromLink = new URLSearchParams(location.hash.slice(1)).get('g')
  if (fromLink) localStorage.setItem(INVITE, fromLink)
  return fromLink ?? localStorage.getItem(INVITE) ?? ''
}

const FAN = [15, 16, 17, 18, 19, 20, 21] // do 3 ao 9 de copas: uma canastra limpa

export function Entrada() {
  const [invite] = useState(inviteCode)
  const [mode, setMode] = useState<'login' | 'register'>(invite ? 'register' : 'login')
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [groupCode, setGroupCode] = useState(invite)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const registering = mode === 'register'

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      setSession(await call<Session>(mode, { name, pin, ...(registering && { groupCode: groupCode.trim() }) }))
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <main className="entry">
      <div className="fan" aria-hidden="true">
        {FAN.map((card, i) => (
          <span key={card} style={{ '--i': i - 3 } as React.CSSProperties}><CardFace card={card} /></span>
        ))}
      </div>
      <h1>Buraco</h1>
      <form className="panel" onSubmit={submit}>
        <h2>{registering ? 'Crie seu nome no jogo' : 'Entre para jogar'}</h2>
        <label>
          Nome
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" maxLength={20} required />
        </label>
        <label>
          Senha
          <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} minLength={4} maxLength={100}
            autoComplete={registering ? 'new-password' : 'current-password'} required />
          {registering && <small>Pelo menos 4 caracteres. Não use uma senha de outro site.</small>}
        </label>
        {registering && !invite && (
          <label>
            Código do grupo
            <input value={groupCode} onChange={(e) => setGroupCode(e.target.value)} autoComplete="off" required />
            <small>Ele já vem no link de convite de quem criou a mesa.</small>
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{registering ? 'Criar e entrar' : 'Entrar'}</button>
        <button type="button" className="link" onClick={() => { setMode(registering ? 'login' : 'register'); setError('') }}>
          {registering ? 'Já tenho um nome' : 'É a minha primeira vez'}
        </button>
      </form>
    </main>
  )
}
