import { useState } from 'react'
import { Link, useLocation } from 'wouter'
import type { Seat } from '../../supabase/functions/_shared/game/round.ts'
import type { TableView } from '../../supabase/functions/_shared/server/store.ts'
import { getSession } from '../api.ts'
import type { TableHook } from '../useTable.ts'
import { TableChat } from '../components/TableChat.tsx'
import { useChatNotifications } from '../useChatNotifications.ts'

type Spot = { seat: Seat } | { id: string }

export function Sala({ table, view, me }: { table: TableHook; view: TableView; me: string }) {
  const [, go] = useLocation()
  const [picked, setPicked] = useState<Spot | null>(null)
  const [copied, setCopied] = useState(false)
  const [manualLink, setManualLink] = useState<string | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const { unread: chatUnread, notice: chatNotice } = useChatNotifications(view, me, chatOpen, localStorage.getItem('buraco.sound') !== 'off')
  const chatUnreadText = chatUnread === 1 ? '1 nova mensagem' : `${chatUnread} novas mensagens`
  const isOwner = view.ownerId === me
  const member = (id: string) => view.members.find((m) => m.id === id)
  const ownerName = member(view.ownerId)?.name
  const seated = view.seats.filter((id) => id !== null)
  const bots = seated.filter((id) => member(id!)?.bot)
  const absent = seated.map((id) => member(id)!).filter((m) => !m.online)
  const ready = seated.length === 4 && absent.length === 0
  const nextWaiting = view.queue.map((id) => member(id)!).find((m) => m.online)

  const idAt = (s: Spot) => ('seat' in s ? view.seats[s.seat] : s.id)
  const isPicked = (s: Spot) => picked !== null && JSON.stringify(picked) === JSON.stringify(s)

  function tap(spot: Spot) {
    if (!isOwner || table.busy) return
    if (!picked) return setPicked(spot)
    setPicked(null)
    if (isPicked(spot) || (!('seat' in picked) && !('seat' in spot))) return
    const [a, b] = [idAt(picked), idAt(spot)]
    const seats = view.seats.map((id, i) => {
      if ('seat' in picked && picked.seat === i) return b
      if ('seat' in spot && spot.seat === i) return a
      return id
    })
    void table.send({ type: 'arrange', seats })
  }

  async function invite() {
    const url = `${location.origin}/mesa/${view.id}#g=${encodeURIComponent(getSession()?.groupCode ?? '')}`
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title: 'Buraco', text: 'Bora jogar Buraco?', url })
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setManualLink(url)
    }
  }

  const chip = (spot: Spot) => {
    const id = idAt(spot)
    const m = id ? member(id) : null
    return (
      <button type="button" className={`person ${m ? '' : 'empty'} ${m?.bot ? 'bot' : ''} ${m && !m.online ? 'away' : ''} ${isPicked(spot) ? 'picked' : ''}`}
        onClick={() => tap(spot)} disabled={!isOwner} aria-pressed={isPicked(spot)}>
        {m ? m.name : 'Lugar vago'}
        {m && !m.online && <small>ausente</small>}
        {m?.bot && <small>joga sozinho</small>}
        {m && id === view.ownerId && <small>dono da mesa</small>}
      </button>
    )
  }

  return (
    <main className="page lobby">
      <header className="page-head">
        <h1>Sala de espera</h1>
        <nav className="row"><Link href="/ranking" className="link">Ranking</Link><Link href="/" className="link">Início</Link></nav>
      </header>
      <button className={seated.length < 4 ? 'primary' : ''} onClick={invite}>{copied ? 'Link copiado' : 'Convidar amigos'}</button>
      <button className={`chat-open ${chatUnread ? 'has-unread' : ''}`} onClick={() => setChatOpen(true)}
        aria-label={chatUnread ? `Chat da mesa, ${chatUnreadText}` : 'Chat da mesa'}>
        Chat da mesa{chatUnread > 0 && <span className="chat-badge" aria-hidden="true">{chatUnread > 9 ? '9+' : chatUnread}</span>}
      </button>
      {chatNotice && <button className="chat-toast lobby-chat-toast" onClick={() => setChatOpen(true)}>Nova mensagem de {chatNotice.name} · Abrir chat</button>}

      {manualLink && <label>Copie o link do convite<input readOnly value={manualLink} onFocus={(e) => e.target.select()} /></label>}

      <section className="seats" aria-label="Lugares na mesa">
        <div className="pair pair-0"><h2>Dupla 1</h2>{chip({ seat: 0 })}{chip({ seat: 2 })}</div>
        <span className="versus">contra</span>
        <div className="pair pair-1"><h2>Dupla 2</h2>{chip({ seat: 1 })}{chip({ seat: 3 })}</div>
      </section>

      {view.queue.length > 0 && (
        <section>
          <h2>Esperando a vez</h2>
          <ol className="queue">{view.queue.map((id) => <li key={id}>{chip({ id })}</li>)}</ol>
        </section>
      )}

      {table.error && <p className="error" role="alert">{table.error}</p>}

      {isOwner ? (
        <>
          <div className="row bot-controls">
            <button onClick={() => void table.send({ type: 'fill_bots' })} disabled={table.busy || seated.length === 4}>
              Completar com robôs
            </button>
            {bots.length > 0 && <button onClick={() => { setPicked(null); void table.send({ type: 'clear_bots' }) }} disabled={table.busy}>
              Remover robôs
            </button>}
          </div>
          <p className="note">
            {picked ? 'Agora toque em quem vai trocar com essa pessoa.' : 'Para mudar as duplas, toque em duas pessoas e elas trocam de lugar.'}
          </p>
          {picked && 'seat' in picked && nextWaiting && (
            <button onClick={() => { setPicked(null); void table.send({ type: 'replace', seat: picked.seat }) }} disabled={table.busy}>
              Chamar {nextWaiting.name} para esse lugar
            </button>
          )}
          <div className="row">
            <button onClick={() => table.send({ type: 'shuffle' })} disabled={table.busy || seated.length < 2}>Sortear duplas</button>
            <button className="primary" onClick={() => table.send({ type: 'start' })} disabled={table.busy || !ready}>Começar partida</button>
          </div>
          {!ready && (
            <p className="note" role="status">
              {seated.length < 4
                ? `Faltam ${4 - seated.length} para completar a mesa.`
                : `Esperando ${absent.map((m) => m.name).join(' e ')} voltar.`}
            </p>
          )}
        </>
      ) : (
        <p className="note" role="status">Quando a mesa estiver completa, {ownerName} começa a partida.</p>
      )}
      <button className="link" onClick={async () => { if (await table.send({ type: 'leave' })) go('/') }} disabled={table.busy}>Sair da mesa</button>
      {chatOpen && <TableChat table={table} view={view} me={me} onClose={() => setChatOpen(false)} />}
    </main>
  )
}
