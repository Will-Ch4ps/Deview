import { useCallback, useEffect, useRef, useState } from 'react'
import GuestView from './GuestView'
import DeviceMenu from './DeviceMenu'
import { ZoomBadge } from './DeviceFrame'
import { loadCustomPresets, saveCustomPresets, stepZoom, touchOn } from './devices'
import { IconBack, IconPin, IconReload, IconRotate, IconSliders } from './Icons'

const api = window.deview

// A single device in its own OS window (e.g. dragged to a second monitor).
// The page scales to fit the window; resizing the window resizes the device on screen.
export default function Popout({ id }) {
  const [device, setDevice] = useState(null)
  const [url, setUrl] = useState('')
  const [barH, setBarH] = useState(34)
  const [win, setWin] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [onTop, setOnTop] = useState(false)
  const [menu, setMenu] = useState(null)
  const [customPresets, setCustomPresets] = useState(loadCustomPresets)
  const menuBtn = useRef(null)

  useEffect(() => {
    api.popout.get(id).then((r) => {
      if (!r.device) return
      setDevice(r.device)
      setUrl(r.url)
      setBarH(r.barH)
      setOnTop(!!r.device.popOnTop)
      document.title = `${r.device.name} — Deview`
    })
    const onResize = () => setWin({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    const offZoom = api.device.onZoom(({ id: devId, direction }) => {
      if (devId !== id) return
      setDevice((d) => {
        const pageZoom = stepZoom(d.pageZoom, direction)
        api.device.update(id, { pageZoom })
        return { ...d, pageZoom }
      })
    })
    return () => {
      window.removeEventListener('resize', onResize)
      offZoom()
    }
  }, [id])

  useEffect(() => { saveCustomPresets(customPresets) }, [customPresets])

  const fit = device ? Math.min(win.w / device.w, (win.h - barH) / device.h) : 1

  const update = useCallback((_id, patch) => {
    setDevice((d) => {
      const next = { ...d, ...patch }
      // Keep the current on-screen scale when the viewport size changes.
      if ((patch.w && patch.w !== d.w) || (patch.h && patch.h !== d.h)) {
        const s = Math.min(window.innerWidth / d.w, (window.innerHeight - barH) / d.h)
        api.popout.setContentSize(next.w * s, next.h * s)
      }
      if (patch.name) document.title = `${patch.name} — Deview`
      return next
    })
    api.device.update(id, patch)
  }, [id, barH])

  const closeMenu = useCallback(() => setMenu(null), [])

  if (!device) return <div className="dv-pop-empty">Carregando…</div>

  const toggleTop = () => {
    const next = !onTop
    setOnTop(next)
    api.popout.setOnTop(next)
    api.device.update(id, { popOnTop: next })
  }

  const dispW = device.w * fit
  const dispH = device.h * fit

  return (
    <div className="dv-popout">
      <div className="dv-popout-bar" style={{ height: barH }} onDoubleClick={() => setMenu({ anchor: menuBtn.current.getBoundingClientRect() })}>
        <span className="dv-device-name" title={device.name}>{device.name}</span>
        <span className="dv-size">{device.w}×{device.h} · {Math.round(fit * 100)}%</span>
        <div className="dv-device-controls">
          <ZoomBadge zoom={device.pageZoom} onReset={() => update(id, { pageZoom: 1 })} />
          <button className="dv-icon dv-reload" title="Girar" onClick={() => update(id, { w: device.h, h: device.w })}><IconRotate /></button>
          <button className="dv-icon dv-reload" title="Recarregar" onClick={() => api.device.exec(id, 'reload')}><IconReload /></button>
          <button className={`dv-icon${onTop ? ' is-active' : ''}`} title="Sempre no topo" onClick={toggleTop}><IconPin /></button>
          <button
            ref={menuBtn}
            className={`dv-icon${menu ? ' is-active' : ''}`}
            title="Ajustes da tela"
            onClick={() => setMenu((m) => (m ? null : { anchor: menuBtn.current.getBoundingClientRect() }))}
          >
            <IconSliders />
          </button>
          <button className="dv-icon" title="Voltar ao canvas" onClick={() => window.close()}><IconBack /></button>
        </div>
      </div>
      <div className="dv-popout-stage" style={{ top: barH }}>
        <div className="dv-device-body" style={{ width: dispW, height: dispH }}>
          <GuestView deviceId={id} ua={device.ua} initialUrl={url} width={device.w} height={device.h} scale={fit} pageZoom={device.pageZoom || 1} touch={touchOn(device)} />
        </div>
      </div>
      {menu && (
        <DeviceMenu
          device={device}
          anchor={menu.anchor}
          customPresets={customPresets}
          inPopout
          onChange={update}
          onClose={closeMenu}
          onPopout={() => window.close()}
          onSavePreset={(p) => setCustomPresets((l) => [...l, p])}
          onDeletePreset={(i) => setCustomPresets((l) => l.filter((_, j) => j !== i))}
        />
      )}
    </div>
  )
}
