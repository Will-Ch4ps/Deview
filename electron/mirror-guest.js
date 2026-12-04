// Runs inside every device page (in an isolated world, so it never clashes with the page's
// own JS). It reports the user's clicks, scrolls and typing, and replays those reported by
// other devices of the same page. Messages leave through console.debug with a marker that
// the main process listens for.
//
// Replayed clicks/inputs are not "trusted" events, so they are never reported again (no
// loops). Programmatic scrolls do fire trusted scroll events, so reports are muted briefly
// after applying a remote scroll.

function guest() {
  if (window.__deviewMirror) return
  window.__deviewMirror = true

  const MARK = '⁣DEVIEW'
  const send = (m) => console.debug(MARK + JSON.stringify(m))
  const now = () => performance.now()
  let muteScrollUntil = 0

  const CLICKABLE =
    'a,button,summary,label,select,input,textarea,[role=button],[role=tab],[role=link],[role=menuitem],' +
    '[role=option],[role=checkbox],[role=radio],[role=switch],[onclick],[data-testid],[tabindex]'

  function cssPath(el) {
    const parts = []
    while (el && el.nodeType === 1 && el !== document.documentElement) {
      if (el.id && /^[A-Za-z][\w-]*$/.test(el.id)) { parts.unshift(`#${el.id}`); break }
      let i = 1
      for (let s = el.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === el.tagName) i++
      parts.unshift(`${el.tagName.toLowerCase()}:nth-of-type(${i})`)
      el = el.parentElement
    }
    return parts.join('>')
  }

  const textOf = (el) => (el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '')
    .replace(/\s+/g, ' ').trim().slice(0, 120)

  function describe(el) {
    return {
      path: cssPath(el),
      tag: el.tagName,
      id: el.id || '',
      testid: el.getAttribute('data-testid') || '',
      name: el.getAttribute('name') || '',
      href: el.getAttribute('href') || '',
      placeholder: el.getAttribute('placeholder') || '',
      text: textOf(el),
    }
  }

  const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length)

  // Find the same element in this device, even if the responsive layout differs.
  function find(d) {
    const one = (sel) => { try { const el = document.querySelector(sel); return el && visible(el) ? el : null } catch { return null } }
    if (d.testid) { const el = one(`[data-testid="${CSS.escape(d.testid)}"]`); if (el) return el }
    if (d.id) { const el = document.getElementById(d.id); if (el && visible(el)) return el }
    const byPath = d.path ? one(d.path) : null
    if (byPath && byPath.tagName === d.tag && textOf(byPath) === d.text) return byPath
    if (d.name) { const el = one(`${d.tag.toLowerCase()}[name="${CSS.escape(d.name)}"]`); if (el) return el }
    if (d.placeholder) { const el = one(`[placeholder="${CSS.escape(d.placeholder)}"]`); if (el) return el }
    if (d.text) {
      const cands = [...document.querySelectorAll(CLICKABLE)].filter((el) => visible(el) && textOf(el) === d.text)
      const sameTag = cands.filter((el) => el.tagName === d.tag)
      if (sameTag.length) return sameTag[0]
      if (cands.length) return cands[0]
    }
    if (d.href) { const el = one(`a[href="${CSS.escape(d.href)}"]`); if (el) return el }
    return byPath
  }

  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return
    const el = e.target.closest && (e.target.closest(CLICKABLE) || e.target)
    if (el) send({ t: 'click', ...describe(el) })
  }, true)

  document.addEventListener('input', (e) => {
    const el = e.target
    if (!e.isTrusted || !el || !('value' in el) || el.type === 'password' || el.type === 'file') return
    send({ t: 'input', ...describe(el), value: el.value, checked: !!el.checked })
  }, true)

  let pending = null
  document.addEventListener('scroll', (e) => {
    if (now() < muteScrollUntil) return
    const el = e.target === document || e.target === document.documentElement || e.target === document.body
      ? document.scrollingElement : e.target
    if (!el || el.nodeType !== 1) return
    const first = !pending
    pending = el
    if (!first) return
    requestAnimationFrame(() => {
      const t = pending
      pending = null
      const maxY = t.scrollHeight - t.clientHeight
      const maxX = t.scrollWidth - t.clientWidth
      send({
        t: 'scroll',
        path: t === document.scrollingElement ? '' : cssPath(t),
        ry: maxY > 0 ? t.scrollTop / maxY : 0,
        rx: maxX > 0 ? t.scrollLeft / maxX : 0,
      })
    })
  }, true)

  const setNative = (el, prop, value) => {
    const proto = Object.getPrototypeOf(el)
    const desc = Object.getOwnPropertyDescriptor(proto, prop)
    if (desc && desc.set) desc.set.call(el, value)
    else el[prop] = value
  }

  window.__deviewApply = (m) => {
    if (m.t === 'scroll') {
      let el = m.path ? (() => { try { return document.querySelector(m.path) } catch { return null } })() : document.scrollingElement
      if (!el) return
      muteScrollUntil = now() + 200
      el.scrollTop = m.ry * (el.scrollHeight - el.clientHeight)
      el.scrollLeft = m.rx * (el.scrollWidth - el.clientWidth)
    } else if (m.t === 'click') {
      const el = find(m)
      if (el) el.click()
    } else if (m.t === 'input') {
      const el = find(m)
      if (!el) return
      if (el.type === 'checkbox' || el.type === 'radio') setNative(el, 'checked', m.checked)
      else setNative(el, 'value', m.value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
  }
}

const MARK = '⁣DEVIEW'
const GUEST_SCRIPT = `(${guest.toString()})()`

module.exports = { GUEST_SCRIPT, MARK }
