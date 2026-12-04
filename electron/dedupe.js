// Intercepts every http/https request made by the preview session and
// collapses identical GETs: the first device performs the real request,
// the others (in flight, or within `ttlMs`) receive a copy of its response.

// Headers that differ between devices but don't change what the server returns
// (or that we deliberately ignore so mobile/desktop share the same response).
const IGNORED_KEY_HEADERS = new Set([
  'user-agent',
  'referer',
  'origin',
  'cookie',
  'priority',
  'cache-control',
  'pragma',
  'accept-language',
  'accept-encoding',
  'connection',
  'dnt',
  'upgrade-insecure-requests',
])

const { createHash } = require('node:crypto')

const MAX_SHARED_BYTES = 25 * 1024 * 1024
const MAX_MUTATION_BODY = 5 * 1024 * 1024
const MUTATIONS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const NULL_BODY_STATUS = new Set([101, 103, 204, 205, 304])

function createDedupe(ses, onStats) {
  // mutations: identical POST/PUT/PATCH/DELETE (same URL, headers and body) arriving together from
// several devices become one request. That is what mirrored clicks produce, and also how apps
// that read through POST (e.g. Supabase RPC) load on every device at once.
  const settings = { enabled: true, ttlMs: 1500, mutations: true }
  const stats = { total: 0, upstream: 0, saved: 0, passthrough: 0 }
  const log = [] // most recent first
  const inflight = new Map() // key -> Promise<{ entry } | { passthrough: Response }>
  const cache = new Map() // key -> { expires, entry }

  let statsTimer = null
  function record(kind, req) {
    stats.total++
    if (kind === 'upstream') stats.upstream++
    else if (kind === 'pass') { stats.upstream++; stats.passthrough++ }
    else stats.saved++
    log.unshift({ t: Date.now(), kind, method: req.method, url: req.url })
    if (log.length > 200) log.length = 200
    if (!statsTimer) {
      statsTimer = setTimeout(() => {
        statsTimer = null
        onStats(getState())
      }, 200)
    }
  }

  function getState() {
    return { settings: { ...settings }, stats: { ...stats }, log: log.slice(0, 80) }
  }

  const upstream = (req) => ses.fetch(req, { bypassCustomProtocolHandlers: true })

  function keyFor(req) {
    const parts = []
    for (const [name, value] of req.headers) {
      const n = name.toLowerCase()
      if (IGNORED_KEY_HEADERS.has(n) || n.startsWith('sec-')) continue
      parts.push(`${n}:${value}`)
    }
    parts.sort()
    return `${req.url}\n${parts.join('\n')}`
  }

  function isShareableRequest(req) {
    if (!settings.enabled || req.method !== 'GET') return false
    if (req.headers.has('range') || req.headers.has('upgrade')) return false
    const accept = req.headers.get('accept') || ''
    if (accept.includes('text/event-stream')) return false
    return true
  }

  function isShareableResponse(res) {
    const ct = res.headers.get('content-type') || ''
    if (ct.includes('text/event-stream')) return false
    if (ct.startsWith('video/') || ct.startsWith('audio/')) return false
    const len = Number(res.headers.get('content-length') || 0)
    if (len > MAX_SHARED_BYTES) return false
    return true
  }

  function build(entry) {
    const headers = new Headers()
    for (const [k, v] of entry.headers) headers.append(k, v)
    const body = NULL_BODY_STATUS.has(entry.status) ? null : entry.body.slice(0)
    return new Response(body, { status: entry.status, statusText: entry.statusText, headers })
  }

  async function lead(fetchFn) {
    const res = await fetchFn()
    if (!isShareableResponse(res) || res.status < 200 || res.status > 599) return { passthrough: res }
    const body = await res.arrayBuffer()
    // Body is already decoded by net.fetch, so encoding/length headers would be wrong.
    const headers = [...res.headers].filter(([k]) => {
      const n = k.toLowerCase()
      return n !== 'content-encoding' && n !== 'content-length' && n !== 'transfer-encoding'
    })
    return { entry: { status: res.status, statusText: res.statusText, headers, body } }
  }

  // In-flight sharing + short reuse, shared by GETs and mutations.
  async function share(key, req, fetchFn) {
    const now = Date.now()
    const cached = cache.get(key)
    if (cached) {
      if (cached.expires > now) {
        record('cache', req)
        return build(cached.entry)
      }
      cache.delete(key)
    }
    const pending = inflight.get(key)
    if (pending) {
      try {
        const r = await pending
        if (r.entry) {
          record('shared', req)
          return build(r.entry)
        }
      } catch {}
      record('pass', req)
      return fetchFn()
    }
    record('upstream', req)
    const p = lead(fetchFn)
    inflight.set(key, p)
    try {
      const r = await p
      if (r.passthrough) return r.passthrough
      if (settings.ttlMs > 0 && r.entry.status < 400) {
        cache.set(key, { expires: Date.now() + settings.ttlMs, entry: r.entry })
      }
      return build(r.entry)
    } finally {
      inflight.delete(key)
    }
  }

  async function handleMutation(req) {
    const body = req.body ? new Uint8Array(await req.arrayBuffer()) : null
    // The original body stream is consumed, so forward a copy of the request.
    const fwd = new Request(req.url, {
      method: req.method,
      headers: req.headers,
      body,
      redirect: req.redirect,
      credentials: req.credentials,
      referrer: req.referrer,
    })
    const send = () => upstream(fwd.clone())
    if (body && body.byteLength > MAX_MUTATION_BODY) {
      record('pass', req)
      return send()
    }
    const digest = createHash('sha1').update(body || new Uint8Array()).digest('hex')
    return share(`${req.method}|${digest}|${keyFor(req)}`, req, send)
  }

  async function handle(req) {
    if (settings.enabled && settings.mutations && MUTATIONS.has(req.method)) return handleMutation(req)
    if (!isShareableRequest(req)) {
      record('pass', req)
      return upstream(req)
    }

    return share(`GET|${keyFor(req)}`, req, () => upstream(req))
  }

  // Drop expired cache entries periodically so memory doesn't grow.
  setInterval(() => {
    const now = Date.now()
    for (const [k, v] of cache) if (v.expires <= now) cache.delete(k)
  }, 10_000).unref?.()

  ses.protocol.handle('http', handle)
  ses.protocol.handle('https', handle)

  return {
    getState,
    setSettings(next) {
      if (typeof next.enabled === 'boolean') settings.enabled = next.enabled
      if (typeof next.mutations === 'boolean') settings.mutations = next.mutations
      if (Number.isFinite(next.ttlMs)) settings.ttlMs = Math.max(0, Math.min(60_000, next.ttlMs))
      if (!settings.enabled) cache.clear()
      onStats(getState())
    },
    reset() {
      cache.clear()
      stats.total = stats.upstream = stats.saved = stats.passthrough = 0
      log.length = 0
      onStats(getState())
    },
    clearCache() {
      cache.clear()
    },
  }
}

module.exports = { createDedupe }
