import type { CardId } from '../../supabase/functions/_shared/game/cards.ts'
import { sortHand } from '../selection.ts'
import { CardFace } from './Card.tsx'
import { Sheet } from './Sheet.tsx'

export function DiscardSheet({ cards, canTake, busy, onTake, onClose }: {
  cards: CardId[]; canTake: boolean; busy: boolean; onTake: () => void; onClose: () => void
}) {
  return (
    <Sheet title={cards.length ? `Lixo, ${cards.length} ${cards.length === 1 ? 'carta' : 'cartas'}` : 'Lixo vazio'} onClose={onClose}>
      <div className="card-grid">{sortHand(cards).map((card) => <CardFace key={card} card={card} />)}</div>
      {canTake && cards.length > 0 && <button className="primary" disabled={busy} onClick={onTake}>Pegar o lixo</button>}
    </Sheet>
  )
}
