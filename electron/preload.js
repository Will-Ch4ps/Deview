const { contextBridge, ipcRenderer } = require('electron')

const urlArg = process.argv.find((a) => a.startsWith('--deview-url='))?.slice('--deview-url='.length) || ''

function listen(channel, cb) {
  const listener = (_e, payload) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('deview', {
  initialUrl: urlArg,
  dedupe: {
    get: () => ipcRenderer.invoke('dedupe:get'),
    set: (next) => ipcRenderer.invoke('dedupe:set', next),
    reset: () => ipcRenderer.invoke('dedupe:reset'),
    clearCache: () => ipcRenderer.invoke('dedupe:clear-cache'),
    onState: (cb) => listen('dedupe:state', cb),
  },
  device: {
    register: (id, wcId) => ipcRenderer.send('device:register', { id, wcId }),
    unregister: (id, wcId) => ipcRenderer.send('device:unregister', { id, wcId }),
    // action: reload | hardReload | back | forward | devtools | setUA | capture
    exec: (id, action, arg) => ipcRenderer.invoke('device:exec', { id, action, arg }),
    // same, on every device of one page (group = null → every page)
    execGroup: (group, action, arg) => ipcRenderer.invoke('device:exec', { id: null, group, action, arg }),
    update: (id, patch) => ipcRenderer.send('device:update', { id, patch }),
    onUpdate: (cb) => listen('device:update', cb),
    onZoom: (cb) => listen('device:zoom', cb),
  },
  hub: {
    setPages: (urls, deviceGroup) => ipcRenderer.send('hub:set-pages', { urls, deviceGroup }),
    setSync: (on) => ipcRenderer.send('hub:set-sync', on),
    setMirror: (on) => ipcRenderer.send('hub:set-mirror', on),
    navigate: (group, url) => ipcRenderer.send('hub:navigate', { group, url }),
    moveDevice: (id, group) => ipcRenderer.send('hub:move-device', { id, group }),
    onUrl: (cb) => listen('hub:url', cb), // ({ group, url })
  },
  popout: {
    open: (device) => ipcRenderer.send('popout:open', device),
    close: (id) => ipcRenderer.send('popout:close', id),
    focus: (id) => ipcRenderer.send('popout:focus', id),
    get: (id) => ipcRenderer.invoke('popout:get', id),
    setOnTop: (on) => ipcRenderer.send('popout:set-on-top', on),
    setContentSize: (w, h) => ipcRenderer.send('popout:set-content-size', { w, h }),
    onClosed: (cb) => listen('popout:closed', cb),
  },
})
