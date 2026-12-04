import { useEffect, useRef, useState } from 'react'
import { PresetOptions, presetFromValue } from './DeviceMenu'
import { PRESETS, pageLabel } from './devices'

function useOutsideClose(ref, onClose) {
  useEffect(() => {
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose() }
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [ref, onClose])
}

// Choose what the canvas shows: every page, or a single page (which the canvas then frames).
// ✕ closes a page and its screens, after a confirmation click.
export default function PagesMenu({ pages, devices, active, view, onPick, onClosePage, onClose }) {
  const ref = useRef(null)
  const [confirm, setConfirm] = useState(null)
  useOutsideClose(ref, onClose)
  const countOf = (id) => devices.filter((d) => (d.group || 'main') === id).length

  return (
    <div className="dv-menu dv-pages-menu" ref={ref}>
      <div className="dv-menu-group">Mostrar no canvas</div>
      <div className={`dv-page-row${view === 'all' ? ' is-active' : ''}`}>
        <button className="dv-page-pick dv-page-all" onClick={() => onPick('all')}>
          <i />
          <span className="dv-page-name">Todas as páginas</span>
          <span className="dv-page-count">{devices.length} {devices.length === 1 ? 'tela' : 'telas'}</span>
        </button>
      </div>
      {pages.map((p) => {
        const count = countOf(p.id)
        const closable = p.id !== 'main' || count > 0
        return (
          <div
            key={p.id}
            className={`dv-page-row${view === p.id ? ' is-active' : ''}${view === 'all' && active === p.id ? ' is-shown' : ''}`}
            style={{ '--page': p.color }}
          >
            <button className="dv-page-pick" onClick={() => onPick(p.id)} title={`Mostrar só esta página — ${p.url}`}>
              <i />
              <span className="dv-page-name">{pageLabel(p.url)}</span>
              <span className="dv-page-count">{count} {count === 1 ? 'tela' : 'telas'}</span>
            </button>
            {closable && (confirm === p.id ? (
              <button className="dv-confirm" onClick={() => { onClosePage(p.id); setConfirm(null) }}>
                {p.id === 'main' ? 'Remover telas' : 'Fechar página'}
              </button>
            ) : (
              <button
                className="dv-icon"
                title={p.id === 'main' ? 'Remover as telas desta página' : 'Fechar página e suas telas'}
                onClick={() => setConfirm(p.id)}
              >
                ✕
              </button>
            ))}
          </div>
        )
      })}
      <p className="dv-menu-note">
        Escolher uma página mostra só as telas dela e enquadra o canvas nelas (as outras continuam carregadas).
        “Enquadrar” segue essa escolha. A barra de URL controla a página da tela em que você clicou.
      </p>
    </div>
  )
}

// "+ Página": open another URL in its own, independent screen.
export function NewPageForm({ customPresets, defaultPreset, onOpen, onClose }) {
  const ref = useRef(null)
  useOutsideClose(ref, onClose)
  const [url, setUrl] = useState('')
  const [preset, setPreset] = useState(`p:${PRESETS.indexOf(defaultPreset)}`)
  const submit = (e) => {
    e.preventDefault()
    onOpen(url, presetFromValue(preset, customPresets))
  }
  return (
    <form className="dv-menu dv-newpage" ref={ref} onSubmit={submit}>
      <div className="dv-menu-group">Nova página</div>
      <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="URL — ex.: localhost:3000/admin" spellCheck={false} />
      <select value={preset} onChange={(e) => setPreset(e.target.value)}>
        <PresetOptions customPresets={customPresets} />
      </select>
      <button type="submit" className="dv-primary" disabled={!url.trim()}>Abrir</button>
      <p className="dv-menu-note">Abre numa tela separada que navega sozinha. Depois dá para adicionar mais telas a ela com “+ Tela”.</p>
    </form>
  )
}
