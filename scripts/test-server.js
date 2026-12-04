// Tiny server to check deduplication: counts how many times each route is hit.
//   node scripts/test-server.js   →  http://localhost:4100
const http = require('node:http')

const hits = {}
const page = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Deview test</title><style>
body{font-family:system-ui;margin:0;padding:24px;background:#f4f6fb}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.card{background:#fff;border-radius:10px;padding:16px;box-shadow:0 1px 4px #0001}
h1{margin-top:0} .w{color:#5b8cff;font-weight:700}
</style></head><body>
<h1>Deview test <span class="w" id="w"></span></h1>
<p id="api">carregando /api/data…</p>
<button id="post">POST /api/save</button>
<div class="grid">${Array.from({ length: 8 }, (_, i) => `<div class="card">Card ${i + 1}</div>`).join('')}</div>
<script>
document.getElementById('w').textContent = innerWidth + 'px'
addEventListener('resize', () => document.getElementById('w').textContent = innerWidth + 'px')
fetch('/api/data').then(r => r.json()).then(d => document.getElementById('api').textContent = 'API: ' + JSON.stringify(d))
document.getElementById('post').onclick = () => fetch('/api/save', { method: 'POST', body: '{}' })
</script></body></html>`

http
  .createServer((req, res) => {
    const route = `${req.method} ${req.url}`
    hits[route] = (hits[route] || 0) + 1
    console.log(`${new Date().toISOString().slice(11, 23)}  ${route}  (#${hits[route]})`)
    if (req.url === '/hits') {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end(JSON.stringify(hits))
    }
    if (req.url === '/api/data') {
      // simulate a slow API so the three devices overlap in flight
      return setTimeout(() => {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ ok: true, servedAt: Date.now() }))
      }, 400)
    }
    if (req.url === '/api/save') {
      res.writeHead(200, { 'content-type': 'application/json' })
      return res.end('{"saved":true}')
    }
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      return res.end(page)
    }
    res.writeHead(404)
    res.end()
  })
  .listen(4100, () => console.log('test server on http://localhost:4100'))
