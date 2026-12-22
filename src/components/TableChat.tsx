import { type FormEvent, useEffect, useRef, useState } from 'react'
import type { TableView } from '../../supabase/functions/_shared/server/store.ts'
import type { TableHook } from '../useTable.ts'
import { Sheet } from './Sheet.tsx'

export function TableChat({ table, view, me, onClose }: {
  table: TableHook
  view: TableView
  me: string
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const bottom = useRef<HTMLDivElement>(null)
  const messages = view.chat ?? []

  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }) }, [messages.length])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const message = text.trim()
    if (!message || table.busy) return
    if (await table.send({ type: 'chat', text: message })) setText('')
  }

  return <Sheet title="Chat da mesa" onClose={onClose}>
    <div className="chat-messages" role="log" aria-label="Mensagens da mesa" aria-live="polite">
      {messages.length === 0 && <p className="note">Ainda não há mensagens. Diga oi para a mesa!</p>}
      {messages.map((message) => <div key={message.seq} className={`chat-message ${message.playerId === me ? 'mine' : ''}`}>
        <div className="chat-message-head"><strong>{message.playerId === me ? 'Você' : message.name}</strong>
          <time dateTime={new Date(message.at).toISOString()}>{new Date(message.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></div>
        <p>{message.text}</p>
      </div>)}
      <div ref={bottom} />
    </div>
    {table.error && <p className="error" role="alert">{table.error}</p>}
    <form className="chat-composer" onSubmit={submit}>
      <label htmlFor="chat-text">Mensagem</label>
      <div className="row">
        <input id="chat-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={300}
          placeholder="Escreva para a mesa" autoComplete="off" />
        <button className="primary" disabled={table.busy || !text.trim()}>Enviar</button>
      </div>
    </form>
  </Sheet>
}
