import { isCanasta, isCleanCanasta, type Meld as MeldType, meldBonus } from '../../supabase/functions/_shared/game/melds.ts'
import { CardFace } from './Card.tsx'

const LABEL = { 0: '', 100: 'Suja', 200: 'Limpa', 500: 'Ás a 2', 1000: 'Ás a Ás' }

export function Meld({ meld, onAdd }: { meld: MeldType; onAdd?: () => void }) {
  const label = LABEL[meldBonus(meld)]
  const collapsed = isCleanCanasta(meld)
  const visible = collapsed ? [meld.cards[0], meld.cards.at(-1)!] : meld.cards
  const body = (
    <>
      <span className="meld-cards">
        {visible.map((card, i) => <CardFace key={card} card={card} className={`mini ${!collapsed && i === meld.wildIndex ? 'wild' : ''}`} />)}
      </span>
      {label && <strong className={`tag tag-${meldBonus(meld)}`}>{label}
        {collapsed && <span className="meld-count"> · {meld.cards.length} cartas</span>}
      </strong>}
    </>
  )
  const className = `meld ${isCanasta(meld) ? 'canasta' : ''} ${collapsed ? 'clean-collapsed' : ''}`
  return onAdd
    ? <button type="button" className={`${className} open`} onClick={onAdd} aria-label="Colocar as cartas escolhidas neste jogo">{body}</button>
    : <div className={className}>{body}</div>
}
