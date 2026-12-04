import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PRESETS, SCALES, UA_LABEL, clampScale, pageLabel, stepZoom, touchOn } from './devices'
import { IconCamera, IconCode, IconPopout, IconReload, IconRotate } from './Icons'

export function PresetOptions({ customPresets }) {
  const groups = {}
  for (const p of PRESETS) (groups[p.group] ||= []).push(p)
  return (
    <>
      {customPresets.length > 0 && (
        <optgroup label="Meus presets">
          {customPresets.map((p, i) => <option key={`c${i}`} value={`c:${i}`}>{p.name} — {p.w}×{p.h}</option>)}
        </optgroup>
      )}
      {Object.entries(groups).map(([g, items]) => (
        <optgroup key={g} label={g}>
          {items.map((p) => <option key={p.name} value={`p:${PRESETS.indexOf(p)}`}>{p.name} — {p.w}×{p.h}</option>)}
        </optgroup>
      ))}
    </>
  )
}

export function presetFromValue(value, customPresets) {
  const [kind, idx] = value.split(':')
  return kind === 'c' ? customPresets[Number(idx)] : PRESETS[Number(idx)]
}

// Settings popover for one device. Rendered in screen space (outside the zoomed canvas) so it is
// always readable, anchored under the header button that opened it.
export default function DeviceMenu({ device, anchor, customPresets, inPopout, pages, onMovePage, onChange, onClose, onDuplicate, onRemove, onPopout, onSavePreset, onDeletePreset }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ left: anchor.left, top: anchor.bottom + 6 })
  const [toast, setToast] = useState('')

  useLayoutEffect(() => {
    const el = ref.current
    const w = el.offsetWidth
    const h = el.offsetHeight
    let left = Math.min(anchor.right - w, window.innerWidth - w - 8)
    left = Math.max(8, left)
    let top = anchor.bottom + 6
    if (top + h > window.innerHeight - 8) top = Math.max(8, anchor.top - h - 6)
    setPos({ left, top })
  }, [anchor])

  useEffect(() => {
    const onDown = (e) => { if (!ref.current.contains(e.target)) onClose() }
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    // capture: close before a canvas drag starts
    // Clicking inside a page (webview) doesn't reach this document, but it blurs the window.
    const onBlur = () => onClose()
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', onBlur)
    }
  }, [onClose])

  const set = (patch) => onChange(device.id, patch)
  const exec = (action) => window.deview.device.exec(device.id, action)
  const num = (key) => (e) => {
    const v = parseInt(e.target.value, 10)
    if (Number.isFinite(v) && v >= 100 && v <= 8000) set({ [key]: v })
  }
  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(''), 1400) }

  const customIdx = customPresets.findIndex((p) => p.w === device.w && p.h === device.h && p.name === device.name)

  return (
    <div className="dv-pop" ref={ref} style={pos}>
      <div className="dv-pop-row">
        <select
          className="dv-grow"
          value=""
          onChange={(e) => {
            const p = presetFromValue(e.target.value, customPresets)
            if (p) set({ name: p.name, w: p.w, h: p.h, ua: p.ua })
          }}
        >
          <option value="" disabled>Trocar dispositivo…</option>
          <PresetOptions customPresets={customPresets} />
        </select>
      </div>

      {!inPopout && pages && (
        <label className="dv-pop-field">
          <span>Página</span>
          <select className="dv-grow" value={device.group || 'main'} onChange={(e) => onMovePage(device.id, e.target.value)}>
            {pages.map((p) => <option key={p.id} value={p.id}>{pageLabel(p.url)}</option>)}
            <option value="new">↳ Separar em página própria</option>
          </select>
        </label>
      )}

      <label className="dv-pop-field">
        <span>Nome</span>
        <input className="dv-grow" value={device.name} onChange={(e) => set({ name: e.target.value })} />
      </label>

      <div className="dv-pop-field">
        <span>Viewport</span>
        <input className="dv-num" type="number" value={device.w} onChange={num('w')} />
        <span className="dv-x">×</span>
        <input className="dv-num" type="number" value={device.h} onChange={num('h')} />
        <button className="dv-icon" title="Girar" onClick={() => set({ w: device.h, h: device.w })}><IconRotate /></button>
      </div>

      {!inPopout && (
        <div className="dv-pop-field">
          <span title="Tamanho da tela no canvas (não muda a página)">Tamanho</span>
          <input
            className="dv-grow"
            type="range"
            min="10"
            max="200"
            value={Math.round(device.scale * 100)}
            onChange={(e) => set({ scale: clampScale(Number(e.target.value) / 100) })}
          />
          <select value="" onChange={(e) => set({ scale: Number(e.target.value) })} className="dv-scale-pick">
            <option value="" disabled>{Math.round(device.scale * 100)}%</option>
            {SCALES.map((s) => <option key={s} value={s}>{Math.round(s * 100)}%</option>)}
          </select>
        </div>
      )}

      <div className="dv-pop-field">
        <span>Zoom página</span>
        <button className="dv-step" title="Diminuir (Ctrl −)" onClick={() => set({ pageZoom: stepZoom(device.pageZoom, 'out') })}>−</button>
        <span className="dv-zoom-num">{Math.round((device.pageZoom || 1) * 100)}%</span>
        <button className="dv-step" title="Aumentar (Ctrl +)" onClick={() => set({ pageZoom: stepZoom(device.pageZoom, 'in') })}>+</button>
        <button className="dv-grow" title="Ctrl 0" onClick={() => set({ pageZoom: 1 })}>Redefinir</button>
      </div>

      <label className="dv-pop-field">
        <span>Navegador</span>
        <select className="dv-grow" value={device.ua} onChange={(e) => set({ ua: e.target.value })}>
          {Object.entries(UA_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>

      <label className="dv-pop-field dv-pop-check" title="Arrastar com o mouse rola a página como um dedo; a página recebe eventos de toque (touchstart…)">
        <span>Toque</span>
        <input type="checkbox" checked={touchOn(device)} onChange={(e) => set({ touch: e.target.checked })} />
        <em>arrastar com o mouse = deslizar o dedo</em>
      </label>

      <div className="dv-pop-sep" />

      <div className="dv-pop-actions">
        <button onClick={() => exec('reload')}><IconReload /> Recarregar</button>
        <button onClick={() => exec('hardReload')} title="Ignora cache do navegador e do dedupe">Recarregar sem cache</button>
        <button onClick={async () => { await exec('capture'); flash('Screenshot copiado') }}><IconCamera /> Copiar screenshot</button>
        <button onClick={() => exec('devtools')}><IconCode /> DevTools</button>
        {!inPopout && <button onClick={() => { onPopout(device.id, true); onClose() }}><IconPopout /> Abrir em janela</button>}
        {inPopout && <button onClick={() => { onPopout(device.id, false); onClose() }}><IconPopout /> Voltar ao canvas</button>}
        {!inPopout && <button onClick={() => { onDuplicate(device.id); onClose() }}>Duplicar</button>}
        {customIdx >= 0
          ? <button onClick={() => { onDeletePreset(customIdx); flash('Preset removido') }}>Remover dos meus presets</button>
          : <button onClick={() => { onSavePreset({ name: device.name, w: device.w, h: device.h, ua: device.ua }); flash('Salvo em Meus presets') }}>Salvar como preset</button>}
        {!inPopout && <button className="dv-danger" onClick={() => { onRemove(device.id); onClose() }}>Remover tela</button>}
      </div>
      {toast && <div className="dv-toast">{toast}</div>}
    </div>
  )
}
