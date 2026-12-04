const KIND_LABEL = {
  upstream: 'rede',
  shared: 'compartilhada',
  cache: 'cache',
  pass: 'direto',
}

function shortUrl(u) {
  try {
    const url = new URL(u)
    return url.host + url.pathname + url.search
  } catch {
    return u
  }
}

export default function DedupePanel({ state, onClose }) {
  if (!state) return null
  const { settings, stats, log } = state
  const api = window.deview.dedupe
  const pct = stats.total ? Math.round((stats.saved / stats.total) * 100) : 0

  return (
    <aside className="dv-panel">
      <div className="dv-panel-head">
        <strong>Deduplicação de requisições</strong>
        <button onClick={onClose}>✕</button>
      </div>

      <label className="dv-toggle">
        <input type="checkbox" checked={settings.enabled} onChange={(e) => api.set({ enabled: e.target.checked })} />
        Ativado
      </label>
      <label className="dv-field">
        Reaproveitar GET idêntico por
        <input
          type="number"
          min="0"
          max="60000"
          step="250"
          value={settings.ttlMs}
          onChange={(e) => api.set({ ttlMs: Number(e.target.value) })}
        />
        ms
      </label>
      <p className="dv-note">
        Requisições GET iguais feitas ao mesmo tempo pelas telas viram uma só. Depois que a resposta chega, ela
        ainda é reaproveitada pelo tempo acima. POST/PUT/DELETE, streams e Range sempre vão direto para o servidor.
      </p>

      <div className="dv-stats">
        <div><span>{stats.total}</span>total</div>
        <div><span>{stats.upstream}</span>foram à rede</div>
        <div className="is-good"><span>{stats.saved}</span>economizadas ({pct}%)</div>
      </div>
      <div className="dv-panel-actions">
        <button onClick={() => api.reset()}>Zerar</button>
        <button onClick={() => api.clearCache()}>Limpar cache</button>
      </div>

      <ul className="dv-log">
        {log.map((r, i) => (
          <li key={r.t + ':' + i} className={`k-${r.kind}`}>
            <span className="dv-kind">{KIND_LABEL[r.kind]}</span>
            <span className="dv-method">{r.method}</span>
            <span className="dv-path" title={r.url}>{shortUrl(r.url)}</span>
          </li>
        ))}
      </ul>
    </aside>
  )
}
