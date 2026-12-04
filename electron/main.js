const { app, BrowserWindow, Menu, ipcMain, session, webContents, clipboard } = require('electron')
const path = require('node:path')
const { createDedupe } = require('./dedupe')
const { GUEST_SCRIPT, MARK } = require('./mirror-guest')

const MIRROR_WORLD = 1999 // isolated JS world for the mirroring script

const PARTITION = 'persist:deview'
const POPOUT_BAR_H = 34
const isDev = process.argv.includes('--dev')
// `electron . --url=http://localhost:3000` opens straight on that URL.
const urlArg = process.argv.find((a) => a.startsWith('--url='))?.slice(6) || ''

// Debug aid: DEVIEW_PROFILE=<dir> runs with a separate profile (layout, cookies) — used for testing.
if (process.env.DEVIEW_PROFILE) app.setPath('userData', process.env.DEVIEW_PROFILE)

let win = null
let dedupe = null
let quitting = false

// ---------------------------------------------------------------------------
// Device hub: every <webview> (in the canvas or in a pop-out window) registers
// here with its device id, so navigation sync, reload, zoom, screenshots, etc.
// work the same no matter which window the device lives in.
// ---------------------------------------------------------------------------
const hub = {
  sync: true,
  mirror: true, // replay clicks / scroll / typing on the other devices of the same page
  touch: new Map(), // deviceId -> touch emulation on/off
  urls: new Map(), // pageId -> current URL of that page
  deviceGroup: new Map(), // deviceId -> pageId
  devices: new Map(), // deviceId -> webContentsId
  wcToDevice: new Map(), // webContentsId -> deviceId
  commanded: new Set(), // devices we told to navigate; their nav events aren't re-broadcast
}
const popouts = new Map() // deviceId -> { win, device }

function sameUrl(a, b) {
  try { return new URL(a).href === new URL(b).href } catch { return a === b }
}

function sendMain(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

function deviceWc(id) {
  const wcId = hub.devices.get(id)
  const wc = wcId != null ? webContents.fromId(wcId) : null
  return wc && !wc.isDestroyed() ? wc : null
}

const groupOf = (id) => hub.deviceGroup.get(id) || 'main'

// Live devices of one page (or of every page when `group` is falsy).
function devicesIn(group) {
  return [...hub.devices.keys()].filter((id) => !group || groupOf(id) === group)
}

function loadInto(id, url) {
  const wc = deviceWc(id)
  if (!wc) return
  hub.commanded.add(id)
  wc.loadURL(url).catch(() => {})
}

// A device navigated on its own (link click, redirect, SPA route): the other devices of
// the same page follow it. Devices of other pages are never touched.
function onDeviceNavigated(wc, url) {
  const id = hub.wcToDevice.get(wc.id)
  if (!id || hub.commanded.has(id)) return
  const group = groupOf(id)
  if (sameUrl(url, hub.urls.get(group))) return
  hub.urls.set(group, url)
  sendMain('hub:url', { group, url })
  if (!hub.sync) return
  const follow = () => {
    for (const otherId of devicesIn(group)) {
      if (otherId === id) continue
      const other = deviceWc(otherId)
      if (other && !sameUrl(other.getURL(), url) && !other.isLoading()) loadInto(otherId, url)
    }
  }
  // With mirroring on, the click that caused this navigation is also replayed on the other
  // devices; give it a moment so single-page apps route in place instead of fully reloading.
  if (hub.mirror) setTimeout(follow, 600)
  else follow()
}

// ---- touch emulation (mouse drag = finger swipe), via the Chrome DevTools protocol ----
async function applyTouch(wc, on) {
  try {
    if (!wc.debugger.isAttached()) wc.debugger.attach('1.3')
    await wc.debugger.sendCommand('Emulation.setTouchEmulationEnabled', on ? { enabled: true, maxTouchPoints: 5 } : { enabled: false })
    await wc.debugger.sendCommand('Emulation.setEmitTouchEventsForMouse', { enabled: !!on, configuration: 'mobile' })
  } catch (err) {
    console.log('[deview] touch emulation failed:', err.message)
  }
}

// ---- interaction mirroring ----
function injectMirror(wc) {
  wc.executeJavaScriptInIsolatedWorld(MIRROR_WORLD, [{ code: GUEST_SCRIPT }]).catch(() => {})
}

function onMirrorMessage(wc, raw) {
  if (!hub.mirror) return
  const id = hub.wcToDevice.get(wc.id)
  if (!id) return
  let msg
  try { msg = JSON.parse(raw.slice(MARK.length)) } catch { return }
  const code = `window.__deviewApply && window.__deviewApply(${JSON.stringify(msg)})`
  for (const otherId of devicesIn(groupOf(id))) {
    if (otherId === id) continue
    const other = deviceWc(otherId)
    if (other) other.executeJavaScriptInIsolatedWorld(MIRROR_WORLD, [{ code }]).catch(() => {})
  }
}

function attachDevice(id, wcId) {
  const wc = webContents.fromId(wcId)
  if (!wc) return
  const prev = hub.wcToDevice.get(wcId)
  hub.devices.set(id, wcId)
  hub.wcToDevice.set(wcId, id)
  if (prev) return // listeners already attached

  wc.on('did-navigate', (_e, url) => {
    onDeviceNavigated(wc, url)
    const devId = hub.wcToDevice.get(wc.id)
    if (devId && hub.touch.get(devId)) applyTouch(wc, true)
  })
  wc.on('dom-ready', () => injectMirror(wc))
  wc.on('console-message', (e, _level, message) => {
    const text = (e && e.message) || message
    if (typeof text === 'string' && text.startsWith(MARK)) onMirrorMessage(wc, text)
  })
  wc.on('did-navigate-in-page', (_e, url, isMainFrame) => { if (isMainFrame) onDeviceNavigated(wc, url) })
  wc.on('did-stop-loading', () => {
    const devId = hub.wcToDevice.get(wc.id)
    if (devId) hub.commanded.delete(devId)
  })
  // Page zoom (Ctrl+scroll, Ctrl+=/−/0 inside a page) is applied by the window hosting the
  // device, per device — Chromium's own zoom would hit every device on the same host.
  const sendZoom = (direction) => {
    const devId = hub.wcToDevice.get(wc.id)
    const host = wc.hostWebContents
    if (devId && host && !host.isDestroyed()) host.send('device:zoom', { id: devId, direction })
  }
  wc.on('zoom-changed', (_e, direction) => sendZoom(direction))
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return
    const mod = input.control || input.meta
    if (mod && (input.key === '=' || input.key === '+')) { e.preventDefault(); sendZoom('in') }
    else if (mod && input.key === '-') { e.preventDefault(); sendZoom('out') }
    else if (mod && input.key === '0') { e.preventDefault(); sendZoom('reset') }
    else if (input.key === 'F5' || (mod && input.key.toLowerCase() === 'r')) {
      e.preventDefault()
      const hard = input.shift || input.key === 'F5' && input.control
      const devId = hub.wcToDevice.get(wc.id)
      for (const id of devicesIn(devId && groupOf(devId))) execOn(id, hard ? 'hardReload' : 'reload')
    }
  })
  // The page that triggered registration is already loaded: inject now, later loads via dom-ready.
  injectMirror(wc)
  wc.once('destroyed', () => {
    const devId = hub.wcToDevice.get(wcId)
    hub.wcToDevice.delete(wcId)
    if (devId && hub.devices.get(devId) === wcId) hub.devices.delete(devId)
  })
}

async function execOn(id, action, arg) {
  const wc = deviceWc(id)
  if (!wc) return false
  switch (action) {
    case 'reload': wc.reload(); break
    case 'hardReload': dedupe.clearCache(); wc.reloadIgnoringCache(); break
    case 'back': if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); break
    case 'forward': if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); break
    case 'devtools': wc.openDevTools({ mode: 'detach' }); break
    case 'setUA': wc.setUserAgent(arg || wc.session.getUserAgent()); wc.reload(); break
    case 'setTouch': hub.touch.set(id, !!arg); await applyTouch(wc, !!arg); break
    case 'capture': {
      const img = await wc.capturePage()
      clipboard.writeImage(img)
      break
    }
    default: return false
  }
  return true
}

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------
function rendererPrefs() {
  return {
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
    webviewTag: true,
    additionalArguments: urlArg ? [`--deview-url=${urlArg}`] : [],
  }
}

function loadRenderer(w, query) {
  if (isDev) {
    const qs = query ? `?${new URLSearchParams(query)}` : ''
    w.loadURL(`http://127.0.0.1:5199/${qs}`)
  } else {
    w.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), query ? { query } : undefined)
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 1000,
    backgroundColor: '#0f1115',
    title: 'Deview',
    autoHideMenuBar: true,
    webPreferences: rendererPrefs(),
  })
  win.maximize()
  loadRenderer(win)

  // Closing the main window closes everything (pop-outs stay flagged so they reopen next time).
  win.on('close', () => { quitting = true })
  win.on('closed', () => {
    win = null
    app.quit()
  })

  // Debug aid: DEVIEW_CAPTURE=out.png saves a screenshot of the window after it settles.
  if (process.env.DEVIEW_CAPTURE) {
    win.webContents.once('did-finish-load', () => {
      // DEVIEW_MAIN_TEST=<file.js> runs a test module in the main process with the device hub.
      if (process.env.DEVIEW_MAIN_TEST) {
        setTimeout(() => {
          require(process.env.DEVIEW_MAIN_TEST)({ hub, deviceWc, devicesIn, win })
            .then((r) => console.log('[deview] test ->', JSON.stringify(r)))
            .catch((e) => console.log('[deview] test error', e))
        }, 3000)
      }
      // DEVIEW_EVAL=<js> runs a script in the main window first (e.g. to click buttons).
      if (process.env.DEVIEW_EVAL) setTimeout(() => win.webContents.executeJavaScript(process.env.DEVIEW_EVAL).then((r) => r !== undefined && console.log('[deview] eval ->', JSON.stringify(r))).catch((e) => console.log('[deview] eval error', e)), 3000)
      setTimeout(async () => {
        const img = await win.webContents.capturePage()
        require('node:fs').writeFileSync(process.env.DEVIEW_CAPTURE, img.toPNG())
        for (const [id, p] of popouts) {
          const pimg = await p.win.webContents.capturePage()
          require('node:fs').writeFileSync(process.env.DEVIEW_CAPTURE.replace(/\.png$/, `-pop-${id}.png`), pimg.toPNG())
        }
        console.log('[deview] captured', process.env.DEVIEW_CAPTURE, JSON.stringify(dedupe.getState().stats))
      }, Number(process.env.DEVIEW_CAPTURE_DELAY || 6000))
    })
  }
}

function openPopout(device) {
  const existing = popouts.get(device.id)
  if (existing && !existing.win.isDestroyed()) {
    existing.device = device
    existing.win.show()
    existing.win.focus()
    return
  }
  const scale = device.popScale || device.scale || 1
  const b = device.popBounds
  const pw = new BrowserWindow({
    width: Math.round(device.w * scale),
    height: Math.round(device.h * scale) + POPOUT_BAR_H,
    ...(b ? { x: b.x, y: b.y, width: b.width, height: b.height } : {}),
    useContentSize: !b,
    minWidth: 160,
    minHeight: 200,
    backgroundColor: '#0f1115',
    title: `${device.name} — Deview`,
    autoHideMenuBar: true,
    alwaysOnTop: !!device.popOnTop,
    webPreferences: rendererPrefs(),
  })
  popouts.set(device.id, { win: pw, device })
  loadRenderer(pw, { popout: device.id })

  let t = null
  const saveBounds = () => {
    clearTimeout(t)
    t = setTimeout(() => {
      if (pw.isDestroyed()) return
      sendMain('device:update', { id: device.id, patch: { popBounds: pw.getBounds() } })
    }, 400)
  }
  pw.on('move', saveBounds)
  pw.on('resize', saveBounds)
  pw.on('closed', () => {
    popouts.delete(device.id)
    if (!quitting) sendMain('popout:closed', device.id)
  })
}

app.whenReady().then(() => {
  // No default menu: its Zoom/Reload accelerators act on Chromium's shared zoom and the whole app.
  Menu.setApplicationMenu(null)
  const ses = session.fromPartition(PARTITION)
  dedupe = createDedupe(ses, (state) => sendMain('dedupe:state', state))

  ipcMain.handle('dedupe:get', () => dedupe.getState())
  ipcMain.handle('dedupe:set', (_e, next) => dedupe.setSettings(next || {}))
  ipcMain.handle('dedupe:reset', () => dedupe.reset())
  ipcMain.handle('dedupe:clear-cache', () => dedupe.clearCache())

  ipcMain.on('device:register', (_e, { id, wcId }) => attachDevice(id, wcId))
  ipcMain.on('device:unregister', (_e, { id, wcId }) => {
    if (hub.devices.get(id) === wcId) hub.devices.delete(id)
    hub.wcToDevice.delete(wcId)
  })
  // id → one device; otherwise every device of `group` (or of all pages when group is null).
  ipcMain.handle('device:exec', (_e, { id, group, action, arg }) => {
    if (id) return execOn(id, action, arg)
    return Promise.all(devicesIn(group).map((d) => execOn(d, action, arg)))
  })
  // A pop-out changed its device (size, preset...): tell the main window, which owns the layout.
  ipcMain.on('device:update', (_e, { id, patch }) => {
    const p = popouts.get(id)
    if (p) p.device = { ...p.device, ...patch }
    sendMain('device:update', { id, patch })
  })

  // Layout from the main window: which page each device belongs to, and the URL of pages
  // the hub doesn't know yet (known pages keep the URL the hub tracked from navigation).
  ipcMain.on('hub:set-pages', (_e, { urls, deviceGroup }) => {
    for (const [g, url] of Object.entries(urls)) if (!hub.urls.has(g)) hub.urls.set(g, url)
    for (const g of [...hub.urls.keys()]) if (!(g in urls)) hub.urls.delete(g)
    hub.deviceGroup = new Map(Object.entries(deviceGroup))
  })
  ipcMain.on('hub:set-sync', (_e, on) => { hub.sync = !!on })
  ipcMain.on('hub:set-mirror', (_e, on) => { hub.mirror = !!on })
  ipcMain.on('hub:navigate', (_e, { group, url }) => {
    hub.urls.set(group, url)
    for (const id of devicesIn(group)) loadInto(id, url)
  })
  // A device moved to another page: show that page's URL.
  ipcMain.on('hub:move-device', (_e, { id, group }) => {
    hub.deviceGroup.set(id, group)
    const url = hub.urls.get(group)
    if (url) loadInto(id, url)
  })

  ipcMain.on('popout:open', (_e, device) => openPopout(device))
  ipcMain.on('popout:close', (_e, id) => popouts.get(id)?.win.close())
  ipcMain.on('popout:focus', (_e, id) => { const p = popouts.get(id); if (p) { p.win.show(); p.win.focus() } })
  ipcMain.handle('popout:get', (_e, id) => ({ device: popouts.get(id)?.device, url: hub.urls.get(groupOf(id)) || '', barH: POPOUT_BAR_H }))
  ipcMain.on('popout:set-on-top', (e, on) => BrowserWindow.fromWebContents(e.sender)?.setAlwaysOnTop(!!on))
  ipcMain.on('popout:set-content-size', (e, { w, h }) => {
    BrowserWindow.fromWebContents(e.sender)?.setContentSize(Math.round(w), Math.round(h) + POPOUT_BAR_H)
  })

  createWindow()
})

// Lock down every <webview>: same shared session, no node, no preload.
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (_ev, webPreferences, params) => {
    delete webPreferences.preload
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    params.partition = PARTITION
  })
  // Links that open new windows navigate inside the same device instead.
  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(({ url }) => {
      contents.loadURL(url)
      return { action: 'deny' }
    })
  }
})

app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => app.quit())
