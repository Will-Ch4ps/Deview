import { useCallback, useEffect, useRef, useState } from 'react'
import DeviceFrame, { startInteraction } from './DeviceFrame'
import SelectionBar from './SelectionBar'
import DeviceMenu, { PresetOptions, presetFromValue } from './DeviceMenu'
import DedupePanel from './DedupePanel'
import { HEADER_H, PAGE_COLORS, PRESETS, pageLabel, stepZoom, defaultDevices, loadCustomPresets, makeDevice, newId, normalizeUrl, saveCustomPresets } from './devices'
import PagesMenu, { NewPageForm } from './PagesMenu'

const STORE_KEY = 'deview:state:v1'

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
    if (s && Array.isArray(s.devices)) return s
  } catch {}
  return null
}

const saved = loadState()
const api = window.deview

export default function App() {
  const [devices, setDevices] = useState(() => saved?.devices ?? defaultDevices())
  const [view, setView] = useState(() => saved?.view ?? { x: 40, y: 60, zoom: 1 })
  // A "page" is a URL shared by a set of devices: devices of the same page follow each other,
  // devices of different pages are independent. 'main' always exists.
  const [pages, setPages] = useState(() => {
    const list = saved?.pages ?? [{ id: 'main', url: saved?.url || 'http://localhost:3000', color: PAGE_COLORS[0] }]
    if (api?.initialUrl) return list.map((p) => (p.id === 'main' ? { ...p, url: api.initialUrl } : p))
    return list
  })
  const [activePage, setActivePage] = useState(() => (saved?.viewPage && saved.viewPage !== 'all' ? saved.viewPage : 'main'))
  // Which page's screens are shown on the canvas: 'all' or a page id. Hidden screens stay
  // loaded (no reload when shown again).
  const [viewPage, setViewPage] = useState(() => saved?.viewPage ?? 'all')
  const isVisible = (d) => viewPage === 'all' || (d.group || 'main') === viewPage
  const page = pages.find((p) => p.id === activePage) || pages[0]
  const url = page.url
  const [input, setInput] = useState(url)
  const [pagesOpen, setPagesOpen] = useState(false)
  const [newPageOpen, setNewPageOpen] = useState(false)
  const [syncNav, setSyncNav] = useState(() => saved?.syncNav ?? true)
  const [mirror, setMirror] = useState(() => saved?.mirror ?? true)
  const [selected, setSelected] = useState(() => new Set()) // Ctrl+click on headers
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const [focusedId, setFocusedId] = useState(null)
  const [menu, setMenu] = useState(null) // { id, anchor }
  const [dedupe, setDedupe] = useState(null)
  const [panelOpen, setPanelOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [customPresets, setCustomPresets] = useState(loadCustomPresets)

  const canvasRef = useRef(null)
  const viewRef = useRef(view)
  viewRef.current = view
  const devicesRef = useRef(devices)
  devicesRef.current = devices
  const activePageRef = useRef(activePage)
  activePageRef.current = activePage

  // Persist layout.
  useEffect(() => {
    const t = setTimeout(() => {
      try { localStorage.setItem(STORE_KEY, JSON.stringify({ devices, view, pages, syncNav, viewPage, mirror })) } catch {}
    }, 300)
    return () => clearTimeout(t)
  }, [devices, view, pages, syncNav, viewPage, mirror])

  // Tell the hub which page each device belongs to (declared before the wiring effect so the
  // hub knows every page URL before pop-outs reopen).
  useEffect(() => {
    api.hub.setPages(
      Object.fromEntries(pages.map((p) => [p.id, p.url])),
      Object.fromEntries(devices.map((d) => [d.id, d.group || 'main'])),
    )
  }, [pages, devices])

  // Pages other than 'main' disappear when their last device is removed.
  useEffect(() => {
    const used = new Set(devices.map((d) => d.group || 'main'))
    if (pages.some((p) => p.id !== 'main' && !used.has(p.id))) {
      setPages((ps) => ps.filter((p) => p.id === 'main' || used.has(p.id)))
    }
  }, [devices, pages])
  useEffect(() => { if (!pages.some((p) => p.id === activePage)) setActivePage('main') }, [pages, activePage])
  useEffect(() => { if (viewPage !== 'all' && !pages.some((p) => p.id === viewPage)) setViewPage('all') }, [pages, viewPage])

  // The URL bar shows the active page.
  useEffect(() => { setInput(url) }, [activePage, url])

  const setPageUrl = useCallback((group, u) => {
    setPages((ps) => ps.map((p) => (p.id === group ? { ...p, url: u } : p)))
  }, [])

  useEffect(() => { saveCustomPresets(customPresets) }, [customPresets])
  useEffect(() => { api.hub.setSync(syncNav) }, [syncNav])
  useEffect(() => { api.hub.setMirror(mirror) }, [mirror])
  // Drop ids of screens that no longer exist from the selection.
  useEffect(() => {
    if (![...selected].every((id) => devices.some((d) => d.id === id))) setSelected((s) => new Set([...s].filter((id) => devices.some((d) => d.id === id))))
  }, [devices, selected])

  const updateDevice = useCallback((id, patch) => {
    setDevices((ds) => ds.map((d) => (d.id === id ? { ...d, ...patch } : d)))
  }, [])

  // Wiring with the main process.
  useEffect(() => {
    api.dedupe.get().then(setDedupe)
    const offs = [
      api.dedupe.onState(setDedupe),
      api.hub.onUrl(({ group, url: u }) => setPageUrl(group, u)),
      api.device.onUpdate(({ id, patch }) => updateDevice(id, patch)),
      // Ctrl+scroll / Ctrl+=/−/0 inside a page → zoom that page's content, like a browser.
      api.device.onZoom(({ id, direction }) => {
        setDevices((ds) => ds.map((d) => (d.id === id ? { ...d, pageZoom: stepZoom(d.pageZoom, direction) } : d)))
      }),
      api.popout.onClosed((id) => updateDevice(id, { popped: false })),
    ]
    // Reopen devices that were in their own window last time.
    for (const d of devicesRef.current) if (d.popped) api.popout.open(d)
    return () => offs.forEach((off) => off())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const navigateAll = (raw) => {
    const target = normalizeUrl(raw)
    if (!target) return
    setPageUrl(activePage, target)
    setInput(target)
    api.hub.navigate(activePage, target)
  }

  const focusDevice = useCallback((id) => {
    setFocusedId(id)
    if (!id) return
    const d = devicesRef.current.find((x) => x.id === id)
    if (d) setActivePage(d.group || 'main')
  }, [])

  // Below everything that's on the canvas, so a new page gets its own row.
  const nextRowY = () => (devices.length ? Math.max(...devices.map((d) => d.y + d.h * d.scale)) + 120 : 0)
  const leftX = () => (devices.length ? Math.min(...devices.map((d) => d.x)) : 0)

  const openNewPage = (rawUrl, preset) => {
    const target = normalizeUrl(rawUrl)
    if (!target || !preset) return
    const id = `p${newId()}`
    const color = PAGE_COLORS[pages.length % PAGE_COLORS.length]
    const dev = { ...makeDevice(preset, leftX(), nextRowY(), preset.w > 1600 ? 0.5 : 1), group: id }
    setPages((ps) => [...ps, { id, url: target, color }])
    setDevices((ds) => [...ds, dev])
    setActivePage(id)
    if (viewPage !== 'all') setViewPage(id)
    setFocusedId(dev.id)
    setNewPageOpen(false)
    // Scroll the canvas so the new screen is in view (it's created below everything else).
    setView((v) => ({ ...v, x: 48 - dev.x * v.zoom, y: 48 + HEADER_H - dev.y * v.zoom }))
  }

  // Move screens to another page. 'new' = a new page with the first screen's URL (a single
  // screen keeps its page as is; several screens from different pages then all show that URL).
  const moveToPage = useCallback((ids, group) => {
    ids = Array.isArray(ids) ? ids : [ids]
    const moving = devicesRef.current.filter((d) => ids.includes(d.id))
    if (!moving.length) return
    let target = group
    if (group === 'new') {
      const from = pages.find((p) => p.id === (moving[0].group || 'main'))
      target = `p${newId()}`
      const url = from?.url || ''
      setPages((ps) => [...ps, { id: target, url, color: PAGE_COLORS[ps.length % PAGE_COLORS.length] }])
      const others = moving.filter((d) => (d.group || 'main') !== from?.id).map((d) => d.id)
      // after the hub learns the new page (set-pages effect), load its URL where it differs
      if (others.length) setTimeout(() => others.forEach((id) => api.hub.moveDevice(id, target)), 50)
    }
    setDevices((ds) => ds.map((d) => (ids.includes(d.id) ? { ...d, group: target } : d)))
    if (group !== 'new') ids.forEach((id) => api.hub.moveDevice(id, target))
    setActivePage(target)
    if (viewPage !== 'all') setViewPage(target)
  }, [pages, viewPage])

  const closePage = (pid) => {
    for (const d of devicesRef.current) if ((d.group || 'main') === pid && d.popped) api.popout.close(d.id)
    setDevices((ds) => ds.filter((d) => (d.group || 'main') !== pid))
  }

  const removeDevice = useCallback((ids) => {
    ids = Array.isArray(ids) ? ids : [ids]
    ids.forEach((id) => api.popout.close(id))
    setDevices((ds) => ds.filter((d) => !ids.includes(d.id)))
  }, [])

  const duplicateDevice = useCallback((ids) => {
    ids = Array.isArray(ids) ? ids : [ids]
    setDevices((ds) => [
      ...ds,
      ...ds.filter((d) => ids.includes(d.id)).map((d) => ({ ...d, id: newId(), popped: false, popBounds: undefined, x: d.x + 40, y: d.y + 40 })),
    ])
  }, [])

  // Header pointer-down: Ctrl/Cmd+click toggles selection; dragging a selected screen moves the
  // whole selection, otherwise just that screen.
  const onHeaderDown = useCallback((id, e) => {
    if (e.button !== 0) return
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault()
      setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
      return
    }
    const sel = selectedRef.current
    const ids = sel.has(id) ? [...sel] : [id]
    if (!sel.has(id) && sel.size) setSelected(new Set())
    focusDevice(id)
    const starts = new Map(devicesRef.current.filter((d) => ids.includes(d.id)).map((d) => [d.id, { x: d.x, y: d.y }]))
    const zoom = viewRef.current.zoom
    startInteraction(e, (dx, dy) => {
      setDevices((ds) => ds.map((d) => {
        const st = starts.get(d.id)
        return st ? { ...d, x: Math.round(st.x + dx / zoom), y: Math.round(st.y + dy / zoom) } : d
      }))
    })
  }, [focusDevice])

  // Line the selected screens up side by side (sorted left to right), top-aligned.
  const arrangeRow = useCallback((ids) => {
    const sel = devicesRef.current.filter((d) => ids.includes(d.id)).sort((a, b) => a.x - b.x)
    if (!sel.length) return
    const top = Math.min(...sel.map((d) => d.y))
    let x = sel[0].x
    const pos = new Map()
    for (const d of sel) { pos.set(d.id, { x, y: top }); x += d.w * d.scale + 60 }
    setDevices((ds) => ds.map((d) => (pos.has(d.id) ? { ...d, ...pos.get(d.id) } : d)))
  }, [])

  const setPopped = useCallback((id, on) => {
    const d = devicesRef.current.find((x) => x.id === id)
    if (!d) return
    if (on) {
      updateDevice(id, { popped: true })
      api.popout.open({ ...d, popped: true })
    } else {
      api.popout.close(id) // the 'closed' event flips popped back to false
    }
  }, [updateDevice])

  const addDevice = (preset) => {
    setAddOpen(false)
    const right = devices.reduce((m, d) => Math.max(m, d.x + d.w * d.scale), 0)
    const top = devices.length ? Math.min(...devices.map((d) => d.y)) : 0
    const scale = preset.w > 1600 ? 0.5 : 1
    const sameGroup = devices.filter((d) => (d.group || 'main') === activePage)
    const pool = sameGroup.length ? sameGroup : devices
    const gRight = pool.reduce((m, d) => Math.max(m, d.x + d.w * d.scale), 0)
    const gTop = pool.length ? Math.min(...pool.map((d) => d.y)) : top
    const dev = { ...makeDevice(preset, pool.length ? gRight + 60 : right, gTop, scale), group: activePage }
    setDevices((ds) => [...ds, dev])
    setFocusedId(dev.id)
  }

  const addCustom = (e) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const w = parseInt(f.get('w'), 10)
    const h = parseInt(f.get('h'), 10)
    if (!(w >= 100 && h >= 100)) return
    addDevice({ name: `Personalizado ${w}×${h}`, w, h, ua: w < 768 ? 'android' : 'desktop' })
  }

  // ---- canvas pan / zoom ----
  const zoomAt = (factor, cx, cy) => {
    setView((v) => {
      const zoom = Math.min(3, Math.max(0.1, v.zoom * factor))
      const k = zoom / v.zoom
      return { zoom, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }
    })
  }

  useEffect(() => {
    const el = canvasRef.current
    const onWheel = (e) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey) {
        zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top)
      } else {
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
        setView((v) => ({ ...v, x: v.x - dx, y: v.y - dy }))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const onCanvasPointerDown = (e) => {
    if (e.target !== canvasRef.current && !e.target.classList.contains('dv-world')) return
    if (e.button !== 0 && e.button !== 1) return
    e.preventDefault()
    setFocusedId(null)
    const start = { ...viewRef.current }
    const sx = e.clientX
    const sy = e.clientY
    document.body.classList.add('dv-interacting', 'dv-panning')
    const move = (ev) => setView((v) => ({ ...v, x: start.x + ev.clientX - sx, y: start.y + ev.clientY - sy }))
    const up = () => {
      document.body.classList.remove('dv-interacting', 'dv-panning')
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // Fit the canvas to the screens of the selected page (or to every screen when 'all').
  const fitTo = useCallback((which) => {
    const el = canvasRef.current
    const ds = devicesRef.current.filter((d) => which === 'all' || (d.group || 'main') === which)
    if (!el || !ds.length) return
    const minX = Math.min(...ds.map((d) => d.x))
    const minY = Math.min(...ds.map((d) => d.y))
    const maxX = Math.max(...ds.map((d) => d.x + d.w * d.scale))
    const maxY = Math.max(...ds.map((d) => d.y + d.h * d.scale))
    const pad = 32
    const availW = el.clientWidth - pad * 2
    const availH = el.clientHeight - pad * 2 - HEADER_H
    const zoom = Math.min(3, Math.max(0.1, Math.min(availW / (maxX - minX), availH / (maxY - minY))))
    setView({
      zoom,
      x: (el.clientWidth - (maxX - minX) * zoom) / 2 - minX * zoom,
      y: HEADER_H + (el.clientHeight - HEADER_H - (maxY - minY) * zoom) / 2 - minY * zoom,
    })
  }, [])
  const viewPageRef = useRef(viewPage)
  viewPageRef.current = viewPage
  const fitAll = useCallback(() => fitTo(viewPageRef.current), [fitTo])

  // Pick what the canvas shows; a page also becomes the one the URL bar controls.
  const showPage = useCallback((which) => {
    setViewPage(which)
    if (which !== 'all') setActivePage(which)
    viewPageRef.current = which
    fitTo(which)
  }, [fitTo])

  // Keyboard shortcuts (when focus is on the app, not inside a page).
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')
      if (!typing) {
        const sel = selectedRef.current
        if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) { e.preventDefault(); removeDevice([...sel]); setSelected(new Set()); return }
        if (e.key === 'Escape' && sel.size) { setSelected(new Set()); return }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
          e.preventDefault()
          const vp = viewPageRef.current
          setSelected(new Set(devicesRef.current.filter((d) => vp === 'all' || (d.group || 'main') === vp).map((d) => d.id)))
          return
        }
      }
      if (!(e.ctrlKey || e.metaKey)) return
      const el = canvasRef.current
      const cx = el.clientWidth / 2
      const cy = el.clientHeight / 2
      if (e.key === '0') { e.preventDefault(); fitAll() }
      else if (e.key === '1') { e.preventDefault(); setView((v) => ({ ...v, zoom: 1 })) }
      else if (e.key === '=' || e.key === '+') { e.preventDefault(); zoomAt(1.2, cx, cy) }
      else if (e.key === '-') { e.preventDefault(); zoomAt(1 / 1.2, cx, cy) }
      else if (e.key.toLowerCase() === 'r') { e.preventDefault(); api.device.execGroup(activePageRef.current, e.shiftKey ? 'hardReload' : 'reload') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fitAll, removeDevice])

  const closeMenu = useCallback(() => setMenu(null), [])
  const openMenu = useCallback((id, anchor) => setMenu((m) => (m?.id === id ? null : { id, anchor })), [])
  const menuDevice = menu && devices.find((d) => d.id === menu.id)

  const saving = dedupe?.stats?.saved ?? 0

  return (
    <div className="dv-app">
      <header className="dv-toolbar">
        <div className="dv-brand">Deview</div>
        <div className="dv-nav">
          <button title="Voltar (telas desta página)" onClick={() => api.device.execGroup(activePage, 'back')}>←</button>
          <button title="Avançar (telas desta página)" onClick={() => api.device.execGroup(activePage, 'forward')}>→</button>
          <button title="Recarregar telas desta página (Ctrl+R · Ctrl+Shift+R sem cache)" onClick={() => api.device.execGroup(activePage, 'reload')}>↻</button>
        </div>
        <div className="dv-pages">
          <button
            className={`dv-page-chip${viewPage === 'all' ? ' is-all' : ''}`}
            style={{ '--page': page.color }}
            title="O que o canvas mostra. A barra de URL controla a página da cor da borda dela."
            onClick={() => setPagesOpen((o) => !o)}
          >
            <i />{viewPage === 'all' ? 'Todas as páginas' : pageLabel(page.url)} <span>▾</span>
          </button>
          {pagesOpen && (
            <PagesMenu
              pages={pages}
              devices={devices}
              active={activePage}
              view={viewPage}
              onPick={(id) => { showPage(id); setPagesOpen(false) }}
              onClosePage={closePage}
              onClose={() => setPagesOpen(false)}
            />
          )}
        </div>
        <form className="dv-url" style={{ '--page': page.color }} onSubmit={(e) => { e.preventDefault(); navigateAll(input) }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={(e) => e.target.select()}
            placeholder="localhost:3000, 5173 ou https://site.com"
            spellCheck={false}
          />
        </form>
        <label className="dv-toggle" title="Quando a URL de uma tela muda, as outras telas da mesma página vão para ela">
          <input type="checkbox" checked={syncNav} onChange={(e) => setSyncNav(e.target.checked)} />
          Sincronizar URL
        </label>
        <label className="dv-toggle" title="Cliques, rolagem e digitação numa tela são repetidos nas outras telas da mesma página (abas, menus e modais que não mudam a URL). POSTs idênticos viram um só no dedupe.">
          <input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} />
          Espelhar interações
        </label>
        <div className="dv-add">
          <button title="Abrir outra URL em telas separadas" onClick={() => { setNewPageOpen((o) => !o); setAddOpen(false) }}>+ Página</button>
          {newPageOpen && (
            <NewPageForm
              customPresets={customPresets}
              defaultPreset={PRESETS.find((p) => p.name === 'Full HD')}
              onOpen={openNewPage}
              onClose={() => setNewPageOpen(false)}
            />
          )}
        </div>
        <div className="dv-add">
          <button className="dv-primary" title="Adicionar uma tela à página ativa" onClick={() => { setAddOpen((o) => !o); setNewPageOpen(false) }}>+ Tela</button>
          {addOpen && (
            <div className="dv-menu" onMouseLeave={() => setAddOpen(false)}>
              <select
                size={14}
                className="dv-preset-list"
                onChange={(e) => {
                  const p = presetFromValue(e.target.value, customPresets)
                  if (p) addDevice(p)
                }}
              >
                <PresetOptions customPresets={customPresets} />
              </select>
              <div className="dv-menu-group">Personalizado</div>
              <form className="dv-custom" onSubmit={addCustom}>
                <input name="w" type="number" defaultValue="1280" min="100" max="8000" />
                <span>×</span>
                <input name="h" type="number" defaultValue="800" min="100" max="8000" />
                <button type="submit">Adicionar</button>
              </form>
            </div>
          )}
        </div>
        <div className="dv-zoom">
          <button title="Diminuir zoom do canvas (Ctrl −)" onClick={() => zoomAt(1 / 1.2, canvasRef.current.clientWidth / 2, canvasRef.current.clientHeight / 2)}>−</button>
          <button className="dv-zoom-val" title="Voltar para 100% (Ctrl+1)" onClick={() => setView((v) => ({ ...v, zoom: 1 }))}>{Math.round(view.zoom * 100)}%</button>
          <button title="Aumentar zoom do canvas (Ctrl +)" onClick={() => zoomAt(1.2, canvasRef.current.clientWidth / 2, canvasRef.current.clientHeight / 2)}>+</button>
          <button title={viewPage === 'all' ? 'Enquadrar todas as telas (Ctrl+0)' : 'Enquadrar as telas desta página (Ctrl+0)'} onClick={fitAll}>Enquadrar</button>
        </div>
        <button className={`dv-dedupe-btn${dedupe?.settings?.enabled ? '' : ' is-off'}`} onClick={() => setPanelOpen((o) => !o)} title="Requisições deduplicadas">
          {dedupe?.settings?.enabled ? `⚡ ${saving} economizadas` : 'Dedupe desligado'}
        </button>
      </header>

      <div className="dv-main">
        <div className="dv-canvas" ref={canvasRef} onPointerDown={onCanvasPointerDown}>
          <div className="dv-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
            {devices.map((d) => (
              <DeviceFrame
                key={d.id}
                device={d}
                zoom={view.zoom}
                initialUrl={(pages.find((p) => p.id === (d.group || 'main')) || pages[0]).url}
                hidden={!isVisible(d)}
                pageColor={pages.length > 1 ? (pages.find((p) => p.id === (d.group || 'main')) || pages[0]).color : null}
                focused={focusedId === d.id}
                selected={selected.has(d.id)}
                onHeaderDown={onHeaderDown}
                menuOpen={menu?.id === d.id}
                onChange={updateDevice}
                onFocus={focusDevice}
                onMenu={openMenu}
                onPopout={setPopped}
              />
            ))}
          </div>
          {selected.size > 0 && (
            <SelectionBar
              ids={[...selected]}
              devices={devices}
              pages={pages}
              onChange={updateDevice}
              onRemove={(ids) => { removeDevice(ids); setSelected(new Set()) }}
              onDuplicate={duplicateDevice}
              onMovePage={moveToPage}
              onArrange={arrangeRow}
              onPopout={(ids) => ids.forEach((id) => setPopped(id, true))}
              onClear={() => setSelected(new Set())}
            />
          )}
          {!devices.length && <div className="dv-empty">Nenhuma tela. Clique em “+ Tela”.</div>}
          <div className="dv-hint">
            Arraste o fundo para mover · Ctrl+scroll no fundo: zoom do canvas · Ctrl+scroll numa tela: zoom da página · Shift+arrastar o canto: tamanho da tela · Duplo clique no cabeçalho: ajustes · Ctrl+clique no cabeçalho: selecionar várias (Delete exclui)
          </div>
        </div>
        {panelOpen && <DedupePanel state={dedupe} onClose={() => setPanelOpen(false)} />}
      </div>

      {menuDevice && (
        <DeviceMenu
          device={menuDevice}
          anchor={menu.anchor}
          customPresets={customPresets}
          onChange={updateDevice}
          onClose={closeMenu}
          onDuplicate={duplicateDevice}
          onRemove={removeDevice}
          onPopout={setPopped}
          pages={pages}
          onMovePage={moveToPage}
          onSavePreset={(p) => setCustomPresets((list) => [...list, p])}
          onDeletePreset={(i) => setCustomPresets((list) => list.filter((_, j) => j !== i))}
        />
      )}
    </div>
  )
}
