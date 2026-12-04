import { SCALES, pageLabel, touchOn } from './devices'
import { IconPopout, IconReload, IconRotate } from './Icons'

// Floating bar for screens selected with Ctrl+click: bulk actions. Delete / Esc / Ctrl+A work
// from the keyboard too.
export default function SelectionBar({ ids, devices, pages, onChange, onRemove, onDuplicate, onMovePage, onArrange, onPopout, onClear }) {
  const sel = devices.filter((d) => ids.includes(d.id))
  const each = (patchFn) => sel.forEach((d) => onChange(d.id, patchFn(d)))
  const allTouch = sel.every(touchOn)
  const n = sel.length

  return (
    <div className="dv-selbar" onPointerDown={(e) => e.stopPropagation()}>
      <span className="dv-selbar-count">{n} {n === 1 ? 'tela selecionada' : 'telas selecionadas'}</span>
      <button className="dv-icon" title="Recarregar" onClick={() => sel.forEach((d) => window.deview.device.exec(d.id, 'reload'))}><IconReload /></button>
      <button className="dv-icon" title="Girar" onClick={() => each((d) => ({ w: d.h, h: d.w }))}><IconRotate /></button>
      <select value="" title="Tamanho na tela" onChange={(e) => each(() => ({ scale: Number(e.target.value) }))}>
        <option value="" disabled>Tamanho</option>
        {SCALES.map((s) => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
      </select>
      <button title="Arrastar com o mouse = deslizar o dedo" onClick={() => each(() => ({ touch: !allTouch }))}>
        Toque: {allTouch ? 'ligado' : 'desligado'}
      </button>
      <select value="" title="Mover para uma página" onChange={(e) => onMovePage(ids, e.target.value)}>
        <option value="" disabled>Página…</option>
        {pages.map((p) => <option key={p.id} value={p.id}>{pageLabel(p.url)}</option>)}
        <option value="new">↳ Juntar numa página nova</option>
      </select>
      <button title="Alinhar lado a lado" onClick={() => onArrange(ids)}>Lado a lado</button>
      <button className="dv-icon" title="Abrir cada uma em janela separada" onClick={() => onPopout(ids)}><IconPopout /></button>
      <button title="Duplicar" onClick={() => onDuplicate(ids)}>Duplicar</button>
      <button className="dv-danger" title="Excluir (Delete)" onClick={() => onRemove(ids)}>Excluir</button>
      <button className="dv-icon" title="Limpar seleção (Esc)" onClick={onClear}>✕</button>
    </div>
  )
}
