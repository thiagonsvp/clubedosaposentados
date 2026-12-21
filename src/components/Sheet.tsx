import { type ReactNode, useEffect, useRef } from 'react'

/** Janela sobre a mesa. Fecha no botão, no Esc e ao tocar fora. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}>
      <div className="sheet-body">
        <header className="page-head"><h2>{title}</h2><button className="link" onClick={onClose}>Fechar</button></header>
        {children}
      </div>
    </dialog>
  )
}
