import type { CardId } from '../../supabase/functions/_shared/game/cards.ts'
import { sortHand } from '../selection.ts'
import { CardFace } from './Card.tsx'

export interface RevealedPlayer {
  id: string
  name: string
  cards: CardId[]
}

export function HandsReveal({ players, title, compact = false }: {
  players: RevealedPlayer[]; title: string; compact?: boolean
}) {
  return (
    <section className={`hands-reveal ${compact ? 'compact' : ''}`} aria-label="Cartas restantes de todos os jogadores">
      <h2>{title}</h2>
      <div className="hands-reveal-grid">
        {players.map(({ id, name, cards }) => (
          <article key={id} className="revealed-hand" aria-label={`Mão de ${name}`}>
            <header><h3>{name}</h3><span>{cards.length} {cards.length === 1 ? 'carta' : 'cartas'}</span></header>
            {cards.length > 0
              ? <div className="revealed-cards">{sortHand(cards).map((card) => <CardFace key={card} card={card} className={compact ? 'mini' : ''} />)}</div>
              : <p className="note">Sem cartas na mão</p>}
          </article>
        ))}
      </div>
    </section>
  )
}
