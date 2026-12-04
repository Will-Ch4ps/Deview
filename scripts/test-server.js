// Tiny server to try Deview: counts how many times each route is hit (GET /hits).
//   node scripts/test-server.js   →  http://localhost:4100
// The page has in-page tabs (no URL change), a long list to scroll, a POST button and a
// session cookie, to check dedupe, interaction mirroring and touch emulation.
const http = require('node:http')

const hits = {}
let lastSaveCookie = null

const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Deview test</title><style>
body{font-family:system-ui;margin:0;padding:24px;background:#f4f6fb}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.card{background:#fff;border-radius:10px;padding:16px;box-shadow:0 1px 4px #0001}
h1{margin-top:0} .w{color:#5b8cff;font-weight:700}
.tabs{display:flex;gap:6px;margin:12px 0} .tabs button{padding:8px 12px}
.tabs button.on{background:#5b8cff;color:#fff}
</style></head><body>
<h1>Deview test <span class="w" id="w"></span></h1>
<p id="api">carregando /api/data…</p>
<p>toque: <b id="touch">0</b> eventos · <span id="saved"></span></p>
<button id="post">POST /api/save</button>
<div class="tabs"><button class="on">Roteiro</button><button>Notícias</button><button>Configuração</button></div>
<h2 id="tab">Roteiro</h2>
<input id="q" placeholder="Buscar" />
<div class="grid">${Array.from({ length: 40 }, (_, i) => `<div class="card">Card ${i + 1}</div>`).join('')}</div>
<script>
document.getElementById('w').textContent = innerWidth + 'px'
addEventListener('resize', () => document.getElementById('w').textContent = innerWidth + 'px')
fetch('/api/data').then(r => r.json()).then(d => document.getElementById('api').textContent = 'API: ' + JSON.stringify(d))
let touches = 0
addEventListener('touchstart', () => { document.getElementById('touch').textContent = ++touches }, { passive: true })
document.getElementById('post').onclick = () =>
  fetch('/api/save', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"x":1}' })
    .then(r => r.json()).then(d => document.getElementById('saved').textContent = 'salvo #' + d.n + (d.cookie ? ' (com cookie)' : ' (sem cookie)'))
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b))
  document.getElementById('tab').textContent = b.textContent
})
</script></body></html>`

http
  .createServer((req, res) => {
    const route = `${req.method} ${req.url}`
    hits[route] = (hits[route] || 0) + 1
    console.log(`${new Date().toISOString().slice(11, 23)}  ${route}  (#${hits[route]})`)
    const path = req.url.split('?')[0]
    if (path === '/hits') {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify({ hits, lastSaveCookie }))
    }
    if (path === '/api/data') {
      // simulate a slow API so the devices overlap in flight
      return setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, servedAt: Date.now() }))
      }, 400)
    }
    if (path === '/api/save') {
      lastSaveCookie = req.headers.cookie || null
      return setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ saved: true, n: hits[route], cookie: !!req.headers.cookie }))
      }, 300)
    }
    if (path === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'deview_session=abc; Path=/' })
      return res.end(page)
    }
    res.writeHead(404)
    res.end()
  })
  .listen(4100, () => console.log('test server on http://localhost:4100'))
