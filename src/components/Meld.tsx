import { isCanasta, type Meld as MeldType, meldBonus } from '../../supabase/functions/_shared/game/melds.ts'
import { CardFace } from './Card.tsx'

const LABEL = { 0: '', 100: 'Suja', 200: 'Limpa', 500: 'Ás a 2', 1000: 'Ás a Ás' }

export function Meld({ meld, onAdd }: { meld: MeldType; onAdd?: () => void }) {
  const label = LABEL[meldBonus(meld)]
  const body = (
    <>
      <span className="meld-cards">
        {meld.cards.map((card, i) => <CardFace key={card} card={card} className={`mini ${i === meld.wildIndex ? 'wild' : ''}`} />)}
      </span>
      {label && <strong className={`tag tag-${meldBonus(meld)}`}>{label}</strong>}
    </>
  )
  const className = `meld ${isCanasta(meld) ? 'canasta' : ''}`
  return onAdd
    ? <button type="button" className={`${className} open`} onClick={onAdd} aria-label="Colocar as cartas escolhidas neste jogo">{body}</button>
    : <div className={className}>{body}</div>
}
