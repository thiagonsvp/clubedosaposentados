import { useEffect, useRef, type CSSProperties } from 'react'
import type { CardId } from '../../supabase/functions/_shared/game/cards.ts'
import { type Draft, sortHand } from '../selection.ts'
import { CardFace, cardName } from './Card.tsx'

export function Hand({ hand, draft, fresh, freshSource, focusCard, onToggle }: {
  hand: CardId[]; draft: Draft; fresh: CardId[]; freshSource: 'stock' | 'discard' | null
  focusCard: CardId | null; onToggle: (card: CardId) => void
}) {
  const handRef = useRef<HTMLDivElement>(null)
  const staged = new Set(draft.melds.flatMap((m) => m.cards))
  const cards = sortHand(hand).filter((card) => !staged.has(card))
  useEffect(() => {
    if (focusCard === null) return
    const target = handRef.current?.querySelector<HTMLElement>(`[data-card="${focusCard}"]`)
    const scroller = handRef.current?.parentElement
    if (!target || !scroller) return
    const cardRect = target.getBoundingClientRect()
    const scrollRect = scroller.getBoundingClientRect()
    scroller.scrollTo({ left: scroller.scrollLeft + cardRect.left - scrollRect.left - (scrollRect.width - cardRect.width) / 2,
      behavior: 'smooth' })
  }, [focusCard])
  return (
    <div ref={handRef} className={`hand ${cards.length > 14 ? 'crowded' : ''}`} role="group" aria-label={`Sua mão, ${hand.length} cartas`}
      style={{ '--hand-gaps': Math.max(1, cards.length - 1) } as CSSProperties}>
      {cards.map((card) => {
        const on = draft.selected.includes(card)
        return (
          <button key={card} type="button" data-card={card} aria-pressed={on} aria-label={cardName(card)}
            className={`hand-card ${on ? 'on' : ''} ${fresh.includes(card) ? `fresh fresh-${freshSource}` : ''}`} onClick={() => onToggle(card)}>
            <CardFace card={card} />
          </button>
        )
      })}
    </div>
  )
}
