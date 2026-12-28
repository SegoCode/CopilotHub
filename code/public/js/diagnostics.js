import { $, esc, icon, tr } from './dom.js';

// Report metadata only. Do not include feed contents, prompts or storage values.
const deliveryLabels = {
  origin: 'Origin', cache: 'Worker cache', stale: 'Stale cache', browser: 'Browser cache',
  memory: 'Memory', snapshot: 'Snapshot', mixed: 'Mixed', api: 'API', unavailable: 'Unavailable'
};

const displayTime = (ms, options) => ms ? new Date(ms).toLocaleString('en-US', options) : '—';
const iso = ms => ms && Number.isFinite(new Date(ms).getTime()) ? new Date(ms).toISOString() : '—';
const size = bytes => bytes == null ? '—' : (bytes / 1024).toFixed(1) + ' KiB';
const delivery = src => Object.hasOwn(deliveryLabels, src?.delivery) ? deliveryLabels[src.delivery] : 'Unavailable';

export function initDiagnostics({ datasets, getPricingState, snapshot }) {
  function sourceHealth(key, src) {
    if (src.busy || !src.checked) return 'checking';
    if (src.failed) return 'failed';
    const { doc, models, hasArenaMatch } = getPricingState();
    if (src.stale || src.partial?.length || src.error || src.meta?.warning || src.write?.startsWith('Skipped')
        || (key === 'github' && doc.skipped) || (key === 'webdev' && models.length && !hasArenaMatch())) {
      return 'warning';
    }
    return 'ok';
  }

  function sourceReport(key, src) {
    const meta = src.meta || {};
    const req = src.request || {};
    const rows = [
      ['Endpoint', 'GET /api/' + key + ' · ' + src.format],
      ['Last check', iso(src.checked)],
      ['API response', [req.status && 'HTTP ' + req.status, req.ms != null && req.ms + ' ms', req.bytes != null && size(req.bytes)].filter(Boolean).join(' · ') || '—'],
      ['Data timestamp', iso(src.at)],
      ['Delivery', delivery(src)],
      ['Worker TTL', meta.ttl && meta.ttl / 60000 + ' min'],
      ['Browser cache', [src.read, src.write].filter(Boolean).join(' · ')],
      ['Next check', src.busy ? 'Checking…' : iso(src.next)],
      ['Failed checks', src.failures || null],
      ['Error', src.error || meta.error],
      ['Cache warning', meta.warning],
      ['Snapshot error', src.snapshotError]
    ];
    if (src.data) rows.push(...src.metrics(src.data));
    if (key === 'github') rows.push(['Built-in snapshot', snapshot.dataset.date]);
    if (key === 'news' && src.partial?.length) rows.push(['Partial feeds', src.partial.join(', ')], ['Retained articles', meta.retained]);
    const upstream = [];
    function append(origin) {
      const attempts = Array.isArray(origin?.attempts) ? origin.attempts : [];
      for (const step of [...(Array.isArray(origin?.trace) ? origin.trace : []), ...attempts]) {
        if (!step?.url) continue;
        upstream.push({
          url: step.url,
          method: origin.format || (key === 'github' ? 'Markdown' : 'JSON'),
          label: origin.lab,
          at: step.at,
          status: step.status,
          ms: step.ms,
          bytes: step.bytes,
          error: step.error || (attempts.includes(step) ? origin.error : null),
          delivery: origin.lab ? delivery(origin) : null,
          items: origin.count
        });
      }
    }
    for (const origin of Array.isArray(meta.feeds) ? meta.feeds : [meta]) append(origin);
    if (req.failure) for (const origin of Array.isArray(req.failure.feeds) ? req.failure.feeds : [req.failure]) append(origin);
    return {
      source: src.label,
      health: sourceHealth(key, src),
      summary: src.data ? src.summary(src.data) : null,
      details: Object.fromEntries(rows.filter(([, v]) => v != null && v !== '')),
      upstream
    };
  }

  function renderTrace(step) {
    const meta = [
      step.label, step.method, step.delivery, step.items != null && step.items + ' posts',
      step.status && 'HTTP ' + step.status, step.ms != null && step.ms + ' ms', step.bytes != null && size(step.bytes)
    ].filter(Boolean);
    const url = esc(String(step.url));
    const link = url.startsWith('https://') ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}${icon('external')}</a>` : url;
    return `<div class="trace">
      <div>${esc(meta.join(' · '))}</div>${link}
      <small>${iso(step.at)}</small>${step.error ? '<div class="trace-error">' + esc(String(step.error)) + '</div>' : ''}
    </div>`;
  }

  function renderDiagnostics() {
    const sources = Object.entries(datasets);
    const states = sources.map(([key, src]) => sourceHealth(key, src));
    const checking = states.filter(v => v === 'checking').length;
    const issues = states.filter(v => v === 'failed' || v === 'warning').length;
    const state = checking ? 'pending' : issues ? 'fallback' : 'live';
    $('#status').dataset.state = state;
    $('#status span').textContent = tr(state === 'fallback' && !sources.some(([, s]) => s.failed || s.stale || s.partial?.length) ? 'live' : state);
    const health = $('#health');
    health.dataset.state = state;
    health.textContent = checking ? 'Checking ' + checking + ' of ' + sources.length + ' sources'
      : issues ? issues + ' of ' + sources.length + ' sources with issues'
      : 'All ' + sources.length + ' sources operational';
    const next = Math.min(...sources.map(([, s]) => s.next || Infinity));
    $('#next-check').textContent = checking || !Number.isFinite(next) ? 'Checking sources…'
      : 'Next check ' + displayTime(next, { hour: 'numeric', minute: '2-digit' });
    $('#check-now').disabled = !!checking;

    for (const [key, src] of sources) {
      let item = $('#diag-' + key);
      if (!item) {
        item = document.createElement('details');
        item.id = 'diag-' + key;
        item.innerHTML = '<summary class="source-row"></summary><div class="diag-details"></div>';
        $('#source-list').append(item);
      }
      const report = sourceReport(key, src);
      item.dataset.health = report.health;
      const problem = src.error || src.meta?.error || src.meta?.warning ||
        (src.partial?.length ? 'Partial · ' + src.partial.join(', ') : '') ||
        (src.write?.startsWith('Skipped') ? 'Browser cache unavailable' : '');
      const summary = problem || report.summary || 'Waiting for response';
      const mode = report.health === 'checking' ? 'Checking' : delivery(src);
      const day = displayTime(src.at, { month: 'short', day: 'numeric' });
      const time = src.delivery === 'snapshot' ? snapshot.dataset.date
        : displayTime(src.at, { hour: 'numeric', minute: '2-digit', second: '2-digit' });
      item.firstElementChild.innerHTML = `
        <span class="source-name"><span class="diag-symbol">${icon(src.symbol)}</span>
          <span><b>${esc(src.label)}</b><small>${esc(String(summary))}</small></span></span>
        <span class="delivery">${mode}</span>
        <span class="diag-time" title="${iso(src.at)}">${time}<small>${src.delivery === 'snapshot' ? 'Built in' : day}</small></span>
        ${icon('down')}`;
      const stats = Object.entries(report.details).map(([label, value]) =>
        `<dt>${esc(label)}</dt><dd>${esc(String(value))}</dd>`).join('');
      item.lastElementChild.innerHTML = `<dl>${stats}</dl>` +
        (report.upstream.length ? '<h3>Upstream requests</h3>' + report.upstream.map(renderTrace).join('') : '');
    }
  }

  $('#copy-report').onclick = async () => {
    const text = JSON.stringify({
      generatedAt: iso(Date.now()),
      sources: Object.entries(datasets).map(([k, s]) => sourceReport(k, s))
    }, null, 2);
    const field = $('#report-text');
    try {
      await navigator.clipboard.writeText(text);
      $('#copy-report span').textContent = 'Copied';
      setTimeout(() => { $('#copy-report span').textContent = 'Copy report'; }, 1800);
    } catch {
      field.hidden = false;
      field.value = text;
      field.select();
    }
  };
  $('#sources').addEventListener('close', () => { $('#report-text').hidden = true; });

  return { renderDiagnostics };
}
