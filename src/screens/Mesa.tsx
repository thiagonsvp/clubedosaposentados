import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useLocation } from 'wouter'
import type { CardId } from '../../supabase/functions/_shared/game/cards.ts'
import { buildMeld, type WildSide, wildSides } from '../../supabase/functions/_shared/game/melds.ts'
import { OPENING_MINIMUM, RULE_MESSAGES, type Seat, teamOf } from '../../supabase/functions/_shared/game/round.ts'
import type { MatchView } from '../../supabase/functions/_shared/game/view.ts'
import type { TableView } from '../../supabase/functions/_shared/server/store.ts'
import { CardFace } from '../components/Card.tsx'
import { DiscardSheet } from '../components/DiscardPile.tsx'
import { Hand } from '../components/Hand.tsx'
import { Meld } from '../components/Meld.tsx'
import { Regras } from '../components/Regras.tsx'
import { points } from '../components/ScoreTable.tsx'
import { Sheet } from '../components/Sheet.tsx'
import { TableChat } from '../components/TableChat.tsx'
import { getSession } from '../api.ts'
import { draftPoints, EMPTY_DRAFT, reconcile, stageMeld, toggle } from '../selection.ts'
import { useGameSounds } from '../useGameSounds.ts'
import { useChatNotifications } from '../useChatNotifications.ts'
import type { TableHook } from '../useTable.ts'
import { ResumoRodada } from './ResumoRodada.tsx'

type Panel = 'discard' | 'chat' | 'menu' | 'rules' | 'appearance' | 'moves' | 'annul' | null
type TableTheme = 'night' | 'classic' | 'ocean' | 'wine'
type DeckTheme = 'red' | 'blue' | 'gold'
type FreshSource = 'stock' | 'discard' | null
const TABLE_THEMES: { id: TableTheme; label: string }[] = [
  { id: 'night', label: 'Vidro noturno' }, { id: 'classic', label: 'Verde clássico' },
  { id: 'ocean', label: 'Azul oceano' }, { id: 'wine', label: 'Vinho' },
]
const DECK_THEMES: { id: DeckTheme; label: string }[] = [
  { id: 'red', label: 'Vermelho' }, { id: 'blue', label: 'Azul' }, { id: 'gold', label: 'Dourado' },
]
const NO_HAND: CardId[] = []

function fitMelds(section: HTMLElement) {
  const content = section.querySelector<HTMLElement>('.melds')
  if (!content) return
  for (let percent = 100; percent >= 45; percent -= 5) {
    content.style.zoom = String(percent / 100)
    if (section.scrollHeight <= section.clientHeight + 1 && section.scrollWidth <= section.clientWidth + 1) break
  }
}

export function Mesa({ table, view, match }: { table: TableHook; view: TableView; match: MatchView }) {
  const { busy, send } = table
  const me = view.mySeat
  const base = me ?? 0
  const myTeam = teamOf(base)
  const teams = [myTeam, (1 - myTeam) as 0 | 1] as const
  const hand = match.hand ?? NO_HAND
  const tableCardCount = match.melds.flat().reduce((total, meld) => total + meld.cards.length, 0)
  const sectionRefs = useRef<[HTMLElement | null, HTMLElement | null]>([null, null])

  useEffect(() => {
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
    if (!viewport) return
    const previous = viewport.content
    const crowd = Math.max(hand.length - 11, (tableCardCount - 10) * 1.2, 0)
    const scale = Math.max(.5625, .75 - crowd * .00625)
    viewport.content = `width=device-width, initial-scale=${scale.toFixed(4)}, viewport-fit=cover`
    return () => { viewport.content = previous }
  }, [hand.length, tableCardCount])

  useLayoutEffect(() => {
    const sections = sectionRefs.current.filter((section): section is HTMLElement => section !== null)
    const fit = () => sections.forEach(fitMelds)
    fit()
    const observer = new ResizeObserver(fit)
    sections.forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [match.melds, hand.length])

  const [rawDraft, setDraft] = useState(EMPTY_DRAFT)
  const [round, setRound] = useState(match.roundNumber)
  // Grava o rascunho corrigido: uma carta que saiu e voltou não pode vir selecionada.
  const draft = round === match.roundNumber ? reconcile(rawDraft, hand) : EMPTY_DRAFT
  if (round !== match.roundNumber) setRound(match.roundNumber)
  if (draft !== rawDraft) setDraft(draft)
  const [, go] = useLocation()
  const [panel, setPanel] = useState<Panel>(null)
  const [tableTheme, setTableTheme] = useState<TableTheme>(() => {
    const saved = localStorage.getItem('buraco.tableTheme')
    return saved === 'classic' || saved === 'ocean' || saved === 'wine' ? saved : 'night'
  })
  const [deckTheme, setDeckTheme] = useState<DeckTheme>(() => {
    const saved = localStorage.getItem('buraco.deckTheme')
    return saved === 'blue' || saved === 'gold' ? saved : 'red'
  })
  const [localError, setLocalError] = useState<string | null>(null)
  const [askSide, setAskSide] = useState<((side: WildSide) => void) | null>(null)

  // Marca só as cartas da compra atual, inclusive após baixar parte delas.
  const [known, setKnown] = useState<{
    hand: CardId[]; fresh: CardId[]; focus: CardId | null; source: FreshSource; turn: number; round: number
  }>({ hand, fresh: [], focus: null, source: null, turn: match.turn, round: match.roundNumber })
  if (known.turn !== match.turn || known.round !== match.roundNumber) {
    setKnown({ hand, fresh: [], focus: null, source: null, turn: match.turn, round: match.roundNumber })
  } else if (known.hand.length !== hand.length || known.hand.some((c, i) => c !== hand[i])) {
    const arrivals = hand.filter((c) => !known.hand.includes(c))
    const move = match.lastMove
    const source: FreshSource = move?.seat === me && move.text.startsWith('comprou do monte') ? 'stock'
      : move?.seat === me && move.text.startsWith('pegou o lixo') ? 'discard' : null
    const justDrew = arrivals.length > 0 && source !== null
    const fresh = justDrew ? arrivals : known.fresh.filter((c) => hand.includes(c))
    const focus = justDrew ? arrivals.at(-1) ?? null
      : known.focus !== null && fresh.includes(known.focus) ? known.focus : null
    setKnown({ hand, fresh, focus, source: justDrew ? source : known.source,
      turn: match.turn, round: match.roundNumber })
  }

  const member = (seat: number) => view.members.find((m) => m.id === view.seats[seat])
  const nameOf = (seat: number) => member(seat)?.name ?? ''
  const pairName = (team: number) => `${nameOf(team)} e ${nameOf(team + 2)}`
  const names = me === null ? ([pairName(teams[0]), pairName(teams[1])] as const) : (['Nós', 'Eles'] as const)

  const myTurn = me !== null && match.turn === me && match.status === 'playing'
  const { soundEnabled, setSoundEnabled } = useGameSounds(view.version, match, myTurn)
  const { unread: chatUnread, notice: chatNotice } = useChatNotifications(view, getSession()?.playerId ?? '', panel === 'chat', soundEnabled)
  const chatUnreadText = chatUnread === 1 ? '1 nova mensagem' : `${chatUnread} novas mensagens`
  const canDraw = myTurn && match.phase === 'draw' && !busy
  const canDrawStock = canDraw && match.stockCount > 0
  const canTakeDiscard = canDraw && match.discard.length > 0
  const canPlay = myTurn && match.phase === 'play' && !busy
  const canLayDown = canPlay && draft.selected.length >= 3
  const canDiscard = canPlay && draft.selected.length === 1
  const mustOpen = me !== null && match.vulnerable[myTeam] && !match.opened[myTeam]
  const staged = draftPoints(draft)
  const error = localError ?? (table.error === RULE_MESSAGES.CANNOT_EMPTY_HAND && match.mortosCount === 1 && match.stockCount < 3
    ? `O último morto só pode ser pego com pelo menos 3 cartas no monte. Agora há ${match.stockCount}.`
    : table.error)

  function clearErrors() {
    setLocalError(null)
    table.clearError()
  }
  function chooseTableTheme(theme: TableTheme) {
    setTableTheme(theme)
    localStorage.setItem('buraco.tableTheme', theme)
  }
  function chooseDeckTheme(theme: DeckTheme) {
    setDeckTheme(theme)
    localStorage.setItem('buraco.deckTheme', theme)
  }
  function pick(card: CardId) {
    clearErrors()
    setDraft(toggle(draft, card))
  }
  /** Confere o jogo aqui mesmo e, se o curinga couber nas duas pontas, pergunta. */
  function withSide(cards: CardId[], then: (side?: WildSide) => void) {
    clearErrors()
    const built = buildMeld('', cards)
    if (typeof built === 'string') return setLocalError(RULE_MESSAGES[built])
    if (wildSides(cards).length === 2) {
      setAskSide(() => (side: WildSide) => { setAskSide(null); then(side) })
    } else {
      then()
    }
  }
  const layDown = () => withSide(draft.selected, (side) => {
    if (mustOpen) setDraft(stageMeld(draft, side))
    else void send({ type: 'play', action: { type: 'meld', melds: [{ cards: draft.selected, side }] } })
  })
  const extend = (meldId: string, meldCards: CardId[]) => withSide([...meldCards, ...draft.selected], (side) => {
    void send({ type: 'play', action: { type: 'extend', meldId, cards: draft.selected, side } })
  })
  function discardSelected() {
    if (!canDiscard) return
    clearErrors()
    void send({ type: 'play', action: { type: 'discard', card: draft.selected[0] } })
  }
  function tapDiscardPile() {
    if (canDiscard) discardSelected()
    else setPanel('discard')
  }
  function draw(from: 'stock' | 'discard') {
    clearErrors()
    setPanel(null)
    void send({ type: 'play', action: { type: 'draw', from } })
  }

  const turnMember = member(match.turn)
  const prompt = myTurn
    ? match.phase === 'draw' ? match.finalDiscardTurn ? 'Última vez: pegue o lixo, jogue e descarte'
        : 'Sua vez: compre do monte ou pegue o lixo'
      : mustOpen && draft.melds.length > 0 ? `Separados: ${staged} de ${OPENING_MINIMUM} pontos`
        : match.finalDiscardTurn ? 'Última vez: baixe se quiser e descarte para encerrar'
          : 'Baixe se quiser e descarte uma carta'
    : turnMember && !turnMember.online ? `Vez de ${turnMember.name}, que está ausente. A mesa espera.` : `Vez de ${nameOf(match.turn)}`
  const lastMove = match.lastMove && `${match.lastMove.seat === me ? 'Você' : nameOf(match.lastMove.seat)} ${match.lastMove.text}`

  const player = (offset: number, place: string) => {
    const seat = ((base + offset) % 4) as Seat
    const m = member(seat)
    const count = match.handCounts[seat]
    return (
      <div className={`player ${place} ${match.turn === seat && match.status === 'playing' ? 'turn' : ''} ${m?.online ? '' : 'away'}`}>
        {(place === 'left' || place === 'right') && <i className="player-avatar" aria-hidden="true">
          {m?.bot ? <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="24" cy="24" r="20" strokeWidth="2" opacity=".6" />
            <path d="M24 7v5m-3-5h6M10 22h4m20 0h4M15 35l-3 5m21-5 3 5" strokeWidth="2.5" />
            <rect x="13" y="15" width="22" height="19" rx="8" fill="#163247" strokeWidth="2.5" />
            <rect x="17" y="20" width="14" height="8" rx="4" fill="#9de6ef" stroke="none" />
            <circle cx="21" cy="24" r="1.6" fill="#163247" stroke="none" />
            <circle cx="27" cy="24" r="1.6" fill="#163247" stroke="none" />
            <path d="M20 31h8" strokeWidth="1.5" />
          </svg> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="12" cy="8" r="3.3"/><path d="M5.5 20c.4-4 2.6-6 6.5-6s6.1 2 6.5 6"/></svg>}
        </i>}
        {place === 'top' && me !== null && <small>Parceiro</small>}
        <strong>{nameOf(seat)}</strong>
        {place !== 'top' && me !== null && <small>Adversário</small>}
        <span>{count} {count === 1 ? 'carta' : 'cartas'}{m?.online ? '' : ', ausente'}</span>
      </div>
    )
  }

  const teamSection = (i: 0 | 1) => {
    const t = teams[i]
    const gameCount = match.melds[t].length
    return (
      <section key={t} ref={(node) => { sectionRefs.current[i] = node }} className={t === myTeam && canLayDown ? 'meld-target' : ''} aria-label={`Jogos na mesa: ${names[i]}`}>
        {t === myTeam && canLayDown && <button type="button" className="meld-area-action"
          aria-label="Colocar cartas selecionadas na área Nós" onClick={layDown} />}
        <h2>{names[i]}<small>· {gameCount === 0 ? 'Nada na mesa ainda' : `${gameCount} ${gameCount === 1 ? 'jogo' : 'jogos'}`}</small>
          {match.mortosTaken[t] > 0 && <small>· {match.mortosTaken[t] === 1 ? 'pegou 1 morto' : 'pegou 2 mortos'}</small>}
          {t === myTeam && canLayDown && <small className="meld-target-hint">Toque para {mustOpen ? 'separar' : 'baixar'}</small>}</h2>
        <div className="melds">
          {gameCount === 0 && <span className="empty-meld" aria-hidden="true" />}
          {match.melds[t].map((m) => (
            <Meld key={m.id} meld={m} onAdd={canPlay && t === myTeam && draft.selected.length > 0 ? () => extend(m.id, m.cards) : undefined} />
          ))}
        </div>
      </section>
    )
  }

  const visibleDiscard = match.discard.slice(-12)
  const discardWidth = visibleDiscard.length === 0 ? 42 : Math.round(70 - (visibleDiscard.length - 1) * 3.1)
  const discardStyle = {
    '--discard-card-width': `${discardWidth}px`,
    '--discard-card-height': `${Math.round(discardWidth * 1.43)}px`,
    '--discard-card-overlap': `${-Math.round(discardWidth * .68)}px`,
  } as CSSProperties
  return (
    <main className="board" data-table-theme={tableTheme} data-deck-theme={deckTheme}>
      <header className="scoreboard">
        <div className="score-mortos" aria-label={`${match.mortosCount} ${match.mortosCount === 1 ? 'morto' : 'mortos'} restantes`}>
          <span className="card back morto-icon" aria-hidden="true" /><span>Mortos <b>{match.mortosCount}</b></span>
        </div>
        <div className={`score-pill ${match.scores.some((score) => Math.abs(score) >= 1000) ? 'compact' : ''}`}>
          <div className="score-team score-team-0"><span>{names[0]}</span><strong>{points(match.scores[teams[0]])}</strong>{match.vulnerable[teams[0]] && <em>Vulnerável</em>}</div>
          <span className="score-divider" aria-hidden="true">—</span>
          <div className="score-team score-team-1"><strong>{points(match.scores[teams[1]])}</strong><span>{names[1]}</span>{match.vulnerable[teams[1]] && <em>Vulnerável</em>}</div>
        </div>
        <div className="score-tools">
          <button className={`icon-button chat-open ${chatUnread ? 'has-unread' : ''}`}
            aria-label={chatUnread ? `Chat, ${chatUnreadText}` : 'Chat'} title={chatUnread ? chatUnreadText : 'Chat'}
            onClick={() => setPanel('chat')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8 8.6 8.6 0 0 1-3.4-.7L4 20l1.2-4.6A8 8 0 1 1 20 11.5Z"/></svg>
            {chatUnread > 0 && <span className="chat-badge" aria-hidden="true">{chatUnread > 9 ? '9+' : chatUnread}</span>}</button>
          <button className="icon-button" aria-label="Menu" title="Menu" onClick={() => setPanel('menu')}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
        </div>
      </header>

      <div className="table-area">
        <div className="felt">
          {player(2, 'top')}
          {teamSection(1)}
          <div className="table-middle">
            {player(1, 'left')}
            <div className="piles">
              <button className={`pile stock-pile ${canDrawStock ? 'ready' : ''}`} disabled={!canDrawStock} onClick={() => draw('stock')}
                aria-label={`Comprar do monte, ${match.stockCount} cartas`}>
                <span className="card back" /><span>Monte<b>{match.stockCount}</b></span>
              </button>
              <button className={`pile discard-pile ${canTakeDiscard ? 'ready' : ''} ${canDiscard ? 'drop-ready' : ''}`}
                onClick={tapDiscardPile} aria-label={canDiscard ? 'Jogar carta selecionada no lixo' : `Ver o lixo, ${match.discard.length} cartas`}>
                <span className="discard-preview" style={discardStyle} aria-hidden="true">
                  {visibleDiscard.length === 0 ? <span className="card none" /> : visibleDiscard.map((card) => <CardFace key={card} card={card} />)}
                </span>
                <span>Lixo<b>{match.discard.length}</b></span>
              </button>
            </div>
            {player(3, 'right')}
          </div>
          {teamSection(0)}
          {me === null && player(0, 'bottom')}
        </div>
      </div>

      <div className={`status ${myTurn ? 'my-turn' : ''}`} aria-live="polite">
        {error && <p className="error" role="alert">{error}</p>}
        <p className={myTurn ? 'mine' : ''}>{prompt}</p>
        {lastMove && <div className="move-line"><strong>{lastMove}</strong>
          <button className="link" onClick={() => setPanel('moves')}>Jogadas</button></div>}
        {chatNotice && <button className="chat-toast" onClick={() => setPanel('chat')}>Nova mensagem de {chatNotice.name} · Abrir chat</button>}
      </div>

      {me === null ? (
        <p className="watch-note">Você está assistindo. As cartas das mãos ficam escondidas.</p>
      ) : (
        <footer className="mine-area">
          <div className="hand-scroll">
            <div className="hand-heading"><strong>Sua mão</strong><span>{hand.length} cartas{draft.selected.length > 0 && ` · ${draft.selected.length} selecionadas`}</span>
              {known.fresh.length > 0 && <small className={`fresh-note ${known.source}`} role="status">
                {known.source === 'discard' ? `${known.fresh.length} ${known.fresh.length === 1 ? 'carta' : 'cartas'} do lixo` : 'Carta do monte'}
              </small>}
              {hand.length > 16 && known.fresh.length === 0 && <small className="hand-scroll-hint">Role para ver mais ↓</small>}</div>
            {draft.melds.length > 0 && (
              <div className="staged">
                {draft.melds.map((m, i) => (
                  <button key={m.cards[0]} type="button" aria-label="Devolver este jogo para a mão"
                    onClick={() => setDraft({ ...draft, melds: draft.melds.filter((_, j) => j !== i) })}>
                    {m.cards.map((card) => <CardFace key={card} card={card} className="mini" />)}
                  </button>
                ))}
              </div>
            )}
            <Hand hand={hand} draft={draft} fresh={known.fresh} freshSource={known.source} focusCard={known.focus}
              tableCardCount={tableCardCount} onToggle={pick} />
          </div>
          <div className="actions">
            {mustOpen && (
              <button disabled={!canPlay || staged < OPENING_MINIMUM} className="primary"
                onClick={() => { clearErrors(); void send({ type: 'play', action: { type: 'meld', melds: draft.melds } }) }}>
                Baixar ({staged} de {OPENING_MINIMUM})
              </button>
            )}
            <button className={mustOpen ? '' : 'primary'} disabled={!canPlay || draft.selected.length < 3} onClick={layDown}>
              {mustOpen ? 'Separar jogo' : 'Baixar jogo'}
            </button>
            <button className="discard" disabled={!canDiscard} onClick={discardSelected}>
              Descartar
            </button>
          </div>
        </footer>
      )}

      {match.status === 'round_over' && (
        <ResumoRodada match={match} teams={teams} names={names} canContinue={me !== null} busy={busy} error={table.error}
          players={view.seats.map((id, seat) => ({ id: id ?? String(seat), name: nameOf(seat as Seat), cards: match.finalHands?.[seat] ?? [] }))}
          wentOutName={match.wentOut === null ? null : nameOf(match.wentOut)}
          onNext={() => void send({ type: 'play', action: { type: 'next_round' } })} />
      )}

      {askSide && (
        <Sheet title="Onde fica o curinga?" onClose={() => setAskSide(null)}>
          <div className="row">
            <button className="primary" onClick={() => askSide('low')}>Embaixo da sequência</button>
            <button className="primary" onClick={() => askSide('high')}>Em cima da sequência</button>
          </div>
        </Sheet>
      )}
      {panel === 'discard' && (
        <DiscardSheet cards={match.discard} canTake={canTakeDiscard} busy={busy} onTake={() => draw('discard')} onClose={() => setPanel(null)} />
      )}
      {panel === 'chat' && <TableChat table={table} view={view} me={getSession()?.playerId ?? ''} onClose={() => setPanel(null)} />}
      {panel === 'rules' && <Sheet title="Regras da mesa" onClose={() => setPanel(null)}><Regras /></Sheet>}
      {panel === 'moves' && <Sheet title="Jogadas recentes" onClose={() => setPanel(null)}>
        <ol className="move-list">{[...match.recentMoves].reverse().map((move, index) =>
          <li key={index}><strong>{move.seat === me ? 'Você' : nameOf(move.seat)}</strong> {move.text}</li>)}</ol>
      </Sheet>}
      {panel === 'menu' && (
        <Sheet title="Menu" onClose={() => setPanel(null)}>
          <div className="menu">
            <button onClick={() => setPanel('appearance')}>Personalizar mesa e baralho</button>
            <button aria-pressed={soundEnabled} onClick={() => setSoundEnabled(!soundEnabled)}>
              Som: {soundEnabled ? 'ligado' : 'desligado'}
            </button>
            <button onClick={() => setPanel('rules')}>Regras da mesa</button>
            <Link href="/ranking" className="button">Ranking</Link>
            <Link href="/" className="button">Início</Link>
            {me === null && (
              <button disabled={busy} onClick={async () => { if (await send({ type: 'leave' })) go('/') }}>Sair da mesa</button>
            )}
            {view.canAnnul && <button className="danger" onClick={() => setPanel('annul')}>Encerrar partida sem contar</button>}
          </div>
          {me !== null && <p className="note">Se você sair desta tela, a mesa espera e suas cartas ficam guardadas.</p>}
        </Sheet>
      )}
      {panel === 'appearance' && (
        <Sheet title="Personalizar" onClose={() => setPanel(null)}>
          <div className="appearance-picker">
            <div role="group" aria-label="Cor da mesa">
              <h3>Mesa</h3>
              <div className="appearance-options">
                {TABLE_THEMES.map(({ id, label }) => (
                  <button key={id} type="button" className="appearance-option" aria-pressed={tableTheme === id}
                    onClick={() => chooseTableTheme(id)}>
                    <span className={`appearance-swatch table-swatch-${id}`} aria-hidden="true" />{label}
                  </button>
                ))}
              </div>
            </div>
            <div role="group" aria-label="Estilo do baralho">
              <h3>Baralho</h3>
              <div className="appearance-options">
                {DECK_THEMES.map(({ id, label }) => (
                  <button key={id} type="button" className="appearance-option" aria-pressed={deckTheme === id}
                    onClick={() => chooseDeckTheme(id)}>
                    <span className={`appearance-swatch deck-swatch-${id}`} aria-hidden="true" />{label}
                  </button>
                ))}
              </div>
            </div>
            <button className="primary" onClick={() => setPanel(null)}>Pronto</button>
          </div>
        </Sheet>
      )}
      {panel === 'annul' && (
        <Sheet title="Encerrar sem contar?" onClose={() => setPanel(null)}>
          <p>A partida acaba agora para todos e não entra no ranking. Não dá para desfazer.</p>
          {table.error && <p className="error" role="alert">{table.error}</p>}
          <div className="row">
            <button onClick={() => setPanel(null)}>Continuar jogando</button>
            <button className="danger" disabled={busy} onClick={() => void send({ type: 'annul' })}>Encerrar partida</button>
          </div>
        </Sheet>
      )}
    </main>
  )
}
