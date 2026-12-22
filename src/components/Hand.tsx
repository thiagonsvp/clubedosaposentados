import type { CSSProperties } from 'react'
import type { CardId } from '../../supabase/functions/_shared/game/cards.ts'
import { type Draft, sortHand } from '../selection.ts'
import { CardFace, cardName } from './Card.tsx'

export function Hand({ hand, draft, fresh, onToggle }: {
  hand: CardId[]; draft: Draft; fresh: CardId[]; onToggle: (card: CardId) => void
}) {
  const staged = new Set(draft.melds.flatMap((m) => m.cards))
  const cards = sortHand(hand).filter((card) => !staged.has(card))
  return (
    <div className={`hand ${cards.length > 14 ? 'crowded' : ''}`} role="group" aria-label={`Sua mão, ${hand.length} cartas`}
      style={{ '--hand-gaps': Math.max(1, cards.length - 1) } as CSSProperties}>
      {cards.map((card) => {
        const on = draft.selected.includes(card)
        return (
          <button key={card} type="button" data-card={card} aria-pressed={on} aria-label={cardName(card)}
            className={`hand-card ${on ? 'on' : ''} ${fresh.includes(card) ? 'fresh' : ''}`} onClick={() => onToggle(card)}>
            <CardFace card={card} />
          </button>
        )
      })}
    </div>
  )
}
