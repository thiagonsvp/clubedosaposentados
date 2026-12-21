import { type CardId, rankOf, suitOf } from '../../supabase/functions/_shared/game/cards.ts'
import { rankLabel, suitSymbol } from '../../supabase/functions/_shared/game/match.ts'

const SUIT_NAME = { S: 'espadas', H: 'copas', D: 'ouros', C: 'paus' }
const RANK_NAME: Record<number, string> = { 1: 'Ás', 11: 'Valete', 12: 'Dama', 13: 'Rei' }
/** Impede o celular de trocar o naipe por emoji colorido. */
const TEXT_STYLE = '\uFE0E'

export const cardName = (card: CardId) => `${RANK_NAME[rankOf(card)] ?? rankOf(card)} de ${SUIT_NAME[suitOf(card)]}`

export function CardFace({ card, className = '' }: { card: CardId; className?: string }) {
  return (
    <span className={`card suit-${suitOf(card)} ${className}`} role="img" aria-label={cardName(card)}>
      <span className="card-index" aria-hidden="true">
        <b>{rankLabel(card)}</b>
        <i>{suitSymbol(card)}{TEXT_STYLE}</i>
      </span>
      <span className="card-pip" aria-hidden="true">{suitSymbol(card)}{TEXT_STYLE}</span>
    </span>
  )
}
