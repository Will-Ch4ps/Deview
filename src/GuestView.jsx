import { useEffect, useRef, useState } from 'react'
import { UA } from './devices'

const PARTITION = 'persist:deview'

// The live page of one device. The <webview> is created imperatively once, so React
// never re-creates it (which would reload the page). It registers with the main
// process hub, which drives navigation sync, reload, zoom and screenshots.
// Page zoom works like the browser's Ctrl+/Ctrl−, but per device: at 125% the page gets a
// viewport 1.25× smaller (so innerWidth and media queries react exactly as in Chrome) and is
// drawn 1.25× bigger. Chromium's own zoom can't be used: it is shared by every device on the same host.
export default function GuestView({ deviceId, ua, initialUrl, width, height, scale, pageZoom = 1, touch = false }) {
  const touchRef = useRef(touch)
  touchRef.current = touch
  const hostRef = useRef(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    const wv = document.createElement('webview')
    wv.setAttribute('partition', PARTITION)
    wv.setAttribute('allowpopups', 'true')
    if (UA[ua]) wv.setAttribute('useragent', UA[ua])
    if (initialUrl) wv.setAttribute('src', initialUrl)
    wv.className = 'dv-webview'
    hostRef.current.appendChild(wv)

    let wcId = null
    const onReady = () => {
      const id = wv.getWebContentsId()
      if (id !== wcId) {
        wcId = id
        window.deview.device.register(deviceId, id)
        // touch emulation lives on the page's webContents: (re)apply it for this one
        if (touchRef.current) window.deview.device.exec(deviceId, 'setTouch', true)
      }
    }
    const onStart = () => { setLoading(true); setError(null) }
    const onStop = () => setLoading(false)
    const onFail = (e) => {
      if (!e.isMainFrame || e.errorCode === -3) return
      setError(`${e.errorDescription || 'Falha ao carregar'} (${e.errorCode})\n${e.validatedURL}`)
    }
    wv.addEventListener('dom-ready', onReady)
    wv.addEventListener('did-start-loading', onStart)
    wv.addEventListener('did-stop-loading', onStop)
    wv.addEventListener('did-fail-load', onFail)

    return () => {
      if (wcId != null) window.deview.device.unregister(deviceId, wcId)
      wv.remove()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Touch toggled from the menu.
  const firstTouch = useRef(touch)
  useEffect(() => {
    if (firstTouch.current === touch) return
    firstTouch.current = touch
    window.deview.device.exec(deviceId, 'setTouch', touch)
  }, [touch, deviceId])

  // User-agent changed from the menu: apply it to the live page.
  const firstUa = useRef(ua)
  useEffect(() => {
    if (firstUa.current === ua) return
    firstUa.current = ua
    window.deview.device.exec(deviceId, 'setUA', UA[ua] || '')
  }, [ua, deviceId])

  return (
    <>
      <div
        ref={hostRef}
        className="dv-webview-host"
        style={{ width: width / pageZoom, height: height / pageZoom, transform: `scale(${scale * pageZoom})` }}
      />
      {loading && <div className="dv-loading" />}
      {error && <div className="dv-error">{error}</div>}
    </>
  )
}
