export const UA = {
  ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  desktop: '',
}

// Touch emulation (mouse drag scrolls like a finger) is on by default for phones and tablets.
const TOUCH_UAS = new Set(['ios', 'ipad', 'android', 'androidTablet'])
export const touchOn = (d) => (typeof d.touch === 'boolean' ? d.touch : TOUCH_UAS.has(d.ua))

export const UA_LABEL = {
  ios: 'iPhone (Safari iOS)',
  ipad: 'iPad (Safari iPadOS)',
  android: 'Android (Chrome)',
  androidTablet: 'Tablet Android',
  desktop: 'Desktop (padrão)',
}

// Viewport sizes in CSS pixels (portrait).
export const PRESETS = [
  { group: 'iPhone', name: 'iPhone SE (2ª/3ª)', w: 375, h: 667, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone 12 mini / 13 mini', w: 375, h: 812, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone X / XS / 11 Pro', w: 375, h: 812, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone XR / 11', w: 414, h: 896, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone 12 / 12 Pro', w: 390, h: 844, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone 12 Pro Max', w: 428, h: 926, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone 13 / 13 Pro / 14', w: 390, h: 844, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone 13 Pro Max / 14 Plus', w: 428, h: 926, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone 14 Pro / 15 / 15 Pro / 16', w: 393, h: 852, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone 14 Pro Max / 15 Plus / 15 Pro Max / 16 Plus', w: 430, h: 932, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone 16 Pro', w: 402, h: 874, ua: 'ios' },
  { group: 'iPhone', name: 'iPhone 16 Pro Max', w: 440, h: 956, ua: 'ios' },

  { group: 'Android', name: 'Galaxy S20 / S21', w: 360, h: 800, ua: 'android' },
  { group: 'Android', name: 'Galaxy S22 / S23 / S24', w: 360, h: 780, ua: 'android' },
  { group: 'Android', name: 'Galaxy S23 / S24 Ultra', w: 384, h: 824, ua: 'android' },
  { group: 'Android', name: 'Galaxy A51 / A71', w: 412, h: 914, ua: 'android' },
  { group: 'Android', name: 'Galaxy Z Fold (fechado)', w: 344, h: 882, ua: 'android' },
  { group: 'Android', name: 'Pixel 7 / 8', w: 412, h: 915, ua: 'android' },
  { group: 'Android', name: 'Pixel 8 Pro', w: 448, h: 998, ua: 'android' },
  { group: 'Android', name: 'Android compacto', w: 360, h: 640, ua: 'android' },

  { group: 'Tablet', name: 'iPad Mini (até 5ª)', w: 768, h: 1024, ua: 'ipad' },
  { group: 'Tablet', name: 'iPad Mini (6ª)', w: 744, h: 1133, ua: 'ipad' },
  { group: 'Tablet', name: 'iPad 10ª / iPad Air', w: 820, h: 1180, ua: 'ipad' },
  { group: 'Tablet', name: 'iPad Pro 11"', w: 834, h: 1194, ua: 'ipad' },
  { group: 'Tablet', name: 'iPad Pro 12.9"', w: 1024, h: 1366, ua: 'ipad' },
  { group: 'Tablet', name: 'Galaxy Tab S8', w: 800, h: 1280, ua: 'androidTablet' },
  { group: 'Tablet', name: 'Surface Pro 7', w: 912, h: 1368, ua: 'desktop' },

  { group: 'Desktop', name: 'Notebook HD', w: 1280, h: 720, ua: 'desktop' },
  { group: 'Desktop', name: 'Notebook 1366', w: 1366, h: 768, ua: 'desktop' },
  { group: 'Desktop', name: 'MacBook Air 13"', w: 1440, h: 900, ua: 'desktop' },
  { group: 'Desktop', name: 'Notebook 1536 (125%)', w: 1536, h: 864, ua: 'desktop' },
  { group: 'Desktop', name: 'HD+', w: 1600, h: 900, ua: 'desktop' },
  { group: 'Desktop', name: 'Full HD', w: 1920, h: 1080, ua: 'desktop' },
  { group: 'Desktop', name: 'QHD', w: 2560, h: 1440, ua: 'desktop' },
  { group: 'Desktop', name: 'Ultrawide 2560', w: 2560, h: 1080, ua: 'desktop' },
  { group: 'Desktop', name: 'Ultrawide 3440', w: 3440, h: 1440, ua: 'desktop' },
  { group: 'Desktop', name: '4K', w: 3840, h: 2160, ua: 'desktop' },
]

export const SCALES = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 2]

// Header is drawn at a constant on-screen height regardless of canvas zoom.
export const HEADER_H = 32

const CUSTOM_KEY = 'deview:presets:v1'
export function loadCustomPresets() {
  try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]') } catch { return [] }
}
export function saveCustomPresets(list) {
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list)) } catch {}
}

let counter = 0
export function newId() {
  counter += 1
  return `d${Date.now().toString(36)}${counter}`
}

export function makeDevice(preset, x, y, scale = 1) {
  return { id: newId(), name: preset.name, w: preset.w, h: preset.h, ua: preset.ua, x, y, scale }
}

export function defaultDevices() {
  const p = (name) => PRESETS.find((x) => x.name === name)
  const phone = makeDevice(p('iPhone 12 / 12 Pro'), 0, 0, 1)
  const tablet = makeDevice(p('iPad 10ª / iPad Air'), 390 + 60, 0, 0.75)
  const desktop = makeDevice(p('Full HD'), 390 + 60 + 820 * 0.75 + 60, 0, 0.5)
  return [phone, tablet, desktop]
}

// Same steps as Chrome's page zoom.
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]

export function stepZoom(current = 1, direction) {
  if (direction === 'reset') return 1
  if (direction === 'in') return ZOOM_STEPS.find((z) => z > current + 1e-6) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1]
  return [...ZOOM_STEPS].reverse().find((z) => z < current - 1e-6) ?? ZOOM_STEPS[0]
}

export function clampScale(s) {
  return Math.round(Math.min(3, Math.max(0.1, s)) * 100) / 100
}

export function normalizeUrl(raw) {
  const s = raw.trim()
  if (!s) return ''
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s) || s.startsWith('about:') || s.startsWith('file:')) return s
  if (/^\d+$/.test(s)) return `http://localhost:${s}`
  if (/^(localhost|127\.|0\.0\.0\.0|\[::1\]|192\.168\.|10\.)/i.test(s) || /^[^/]+:\d+/.test(s)) return `http://${s}`
  return `https://${s}`
}

export const PAGE_COLORS = ['#5b8cff', '#3fb97a', '#e0a84a', '#c27bff', '#ef6f8f', '#3cc6d6', '#9bbf3a']

// Short label for a page: host + path, e.g. "localhost:3000/login".
export function pageLabel(url) {
  try {
    const u = new URL(url)
    const path = u.pathname === '/' ? '' : u.pathname
    return (u.host + path).slice(0, 40)
  } catch {
    return url || 'sem URL'
  }
}
