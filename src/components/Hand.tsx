import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import type { CardId } from '../../supabase/functions/_shared/game/cards.ts'
import { type Draft, sortHand } from '../selection.ts'
import { CardFace, cardName } from './Card.tsx'

export function Hand({ hand, draft, fresh, freshSource, focusCard, onToggle }: {
  hand: CardId[]; draft: Draft; fresh: CardId[]; freshSource: 'stock' | 'discard' | null
  focusCard: CardId | null; onToggle: (card: CardId) => void
}) {
  const handRef = useRef<HTMLDivElement>(null)
  const [availableWidth, setAvailableWidth] = useState(390)
  const staged = new Set(draft.melds.flatMap((m) => m.cards))
  const cards = sortHand(hand).filter((card) => !staged.has(card))
  useLayoutEffect(() => {
    const scroller = handRef.current?.parentElement
    if (!scroller) return
    const measure = () => setAvailableWidth(scroller.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [])
  const wide = window.innerWidth >= 768
  const fullWidth = wide ? 88 : 78
  const fullHeight = wide ? 132 : 126
  const usableWidth = Math.max(120, availableWidth - 8)
  const overlap = .62
  const maxPerRow = Math.max(1, Math.floor((usableWidth / 46 - 1) / overlap) + 1)
  const rows = Math.max(1, Math.ceil(cards.length / maxPerRow))
  const perRow = Math.max(1, Math.ceil(cards.length / rows))
  const cardWidth = Math.min(fullWidth, Math.floor(usableWidth / (1 + (perRow - 1) * overlap)))
  const cardHeight = Math.round(fullHeight * cardWidth / fullWidth)
  const step = Math.max(1, Math.floor(cardWidth * overlap))
  useEffect(() => {
    if (focusCard === null) return
    const target = handRef.current?.querySelector<HTMLElement>(`[data-card="${focusCard}"]`)
    const scroller = handRef.current?.parentElement
    if (!target || !scroller) return
    const cardRect = target.getBoundingClientRect()
    const scrollRect = scroller.getBoundingClientRect()
    scroller.scrollTo({ top: scroller.scrollTop + cardRect.top - scrollRect.top - (scrollRect.height - cardRect.height) / 2,
      behavior: 'smooth' })
  }, [focusCard])
  return (
    <div ref={handRef} className={`hand ${cards.length > 14 ? 'crowded' : ''}`} role="group" aria-label={`Sua mão, ${hand.length} cartas`}
      style={{ '--w': `${cardWidth}px`, '--h': `${cardHeight}px`, '--step': `${step}px`, '--cards-per-row': perRow } as CSSProperties}>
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
