import { useRef } from 'react'
import GuestView from './GuestView'
import { HEADER_H, clampScale } from './devices'
import { IconPopout, IconReload, IconSliders } from './Icons'

function startInteraction(e, onMove) {
  e.preventDefault()
  e.stopPropagation()
  document.body.classList.add('dv-interacting')
  const sx = e.clientX
  const sy = e.clientY
  const move = (ev) => onMove(ev.clientX - sx, ev.clientY - sy, ev)
  const up = () => {
    document.body.classList.remove('dv-interacting')
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

// Shown only when the page is zoomed; click to go back to 100%.
export function ZoomBadge({ zoom = 1, onReset }) {
  if (Math.abs(zoom - 1) < 1e-6) return null
  return (
    <button className="dv-zoom-badge" title="Zoom da página — clique para voltar a 100%" onClick={onReset}>
      {Math.round(zoom * 100)}%
    </button>
  )
}

export default function DeviceFrame({ device, zoom, initialUrl, pageColor, hidden, focused, menuOpen, onChange, onFocus, onMenu, onPopout }) {
  const menuBtn = useRef(null)
  const displayW = device.w * device.scale
  const displayH = device.h * device.scale
  const popped = !!device.popped

  const dragMove = (e) => {
    if (e.button !== 0) return
    onFocus(device.id)
    const { x, y } = device
    startInteraction(e, (dx, dy) => onChange(device.id, { x: Math.round(x + dx / zoom), y: Math.round(y + dy / zoom) }))
  }

  // Edges change the viewport size; Shift on the corner changes the display scale instead.
  const dragResize = (axis) => (e) => {
    if (e.button !== 0) return
    onFocus(device.id)
    const { w, h, scale } = device
    const scaleMode = axis === 'xy' && e.shiftKey
    startInteraction(e, (dx, dy) => {
      if (scaleMode) {
        onChange(device.id, { scale: clampScale(scale * (w * scale + dx / zoom) / (w * scale)) })
        return
      }
      const patch = {}
      if (axis.includes('x')) patch.w = Math.max(200, Math.round(w + dx / zoom / scale))
      if (axis.includes('y')) patch.h = Math.max(200, Math.round(h + dy / zoom / scale))
      onChange(device.id, patch)
    })
  }

  const openMenu = () => onMenu(device.id, menuBtn.current.getBoundingClientRect())
  const handle = 12 / zoom

  return (
    <div
      className={`dv-device${focused ? ' is-focused' : ''}${popped ? ' is-popped' : ''}${hidden ? ' is-hidden' : ''}`}
      aria-hidden={hidden || undefined}
      style={{ transform: `translate(${device.x}px, ${device.y}px)`, width: displayW, height: displayH }}
      onPointerDownCapture={() => onFocus(device.id)}
    >
      {/* Header keeps a constant on-screen size whatever the canvas zoom, and exactly the device's width. */}
      <div
        className={`dv-device-header${pageColor ? ' has-page' : ''}`}
        style={{ top: -HEADER_H / zoom, width: displayW * zoom, height: HEADER_H, transform: `scale(${1 / zoom})`, '--page': pageColor || undefined }}
        onPointerDown={dragMove}
        onDoubleClick={openMenu}
      >
        <span className="dv-device-name" title={device.name}>{device.name}</span>
        <span className="dv-size">{device.w}×{device.h} · {Math.round(device.scale * 100)}%</span>
        <div className="dv-device-controls" onPointerDown={(e) => e.stopPropagation()}>
          <ZoomBadge zoom={device.pageZoom} onReset={() => onChange(device.id, { pageZoom: 1 })} />
          {!popped && (
            <button className="dv-icon dv-reload" title="Recarregar" onClick={() => window.deview.device.exec(device.id, 'reload')}>
              <IconReload />
            </button>
          )}
          <button className="dv-icon" title={popped ? 'Trazer de volta ao canvas' : 'Abrir em janela separada'} onClick={() => onPopout(device.id, !popped)}>
            <IconPopout />
          </button>
          <button ref={menuBtn} className={`dv-icon${menuOpen ? ' is-active' : ''}`} title="Ajustes da tela" onClick={openMenu}>
            <IconSliders />
          </button>
        </div>
      </div>

      <div className="dv-device-body" style={{ width: displayW, height: displayH }}>
        {popped ? (
          <div className="dv-popped" style={{ fontSize: Math.max(12, 14 / zoom) }}>
            <div>Em janela separada</div>
            <div className="dv-popped-actions">
              <button onClick={() => window.deview.popout.focus(device.id)}>Mostrar janela</button>
              <button onClick={() => onPopout(device.id, false)}>Trazer de volta</button>
            </div>
          </div>
        ) : (
          <GuestView
            deviceId={device.id}
            ua={device.ua}
            initialUrl={initialUrl}
            width={device.w}
            height={device.h}
            scale={device.scale}
            pageZoom={device.pageZoom || 1}
          />
        )}
        {!popped && (
          <>
            <div className="dv-resize dv-resize-x" style={{ width: handle, right: -handle / 2 }} onPointerDown={dragResize('x')} />
            <div className="dv-resize dv-resize-y" style={{ height: handle, bottom: -handle / 2 }} onPointerDown={dragResize('y')} />
            <div
              className="dv-resize dv-resize-xy"
              style={{ width: handle * 1.6, height: handle * 1.6, right: -handle * 0.8, bottom: -handle * 0.8, borderWidth: 3 / zoom }}
              onPointerDown={dragResize('xy')}
              title="Arraste para redimensionar · Shift+arraste para mudar a escala"
            />
          </>
        )}
      </div>
    </div>
  )
}
