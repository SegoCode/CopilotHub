// Each dataset has its own clock, cache and retry budget. Refresh in the
// background without blocking other sections or discarding a good result.
const INTERVAL = 60 * 60 * 1000;
const storageKey = key => 'copilot-hub:v4:' + key;

export function restoreSource(key, src, storage = localStorage, now = Date.now) {
  try {
    const saved = JSON.parse(storage.getItem(storageKey(key)));
    if (!saved) { src.read = 'Empty'; return; }
    if (!Number.isFinite(saved.at) || saved.at <= 0 || saved.at > now() + 60000) throw new Error('Invalid timestamp');
    const data = src.parse(saved.body);
    Object.assign(src, { data, at: saved.at, meta: saved.meta, delivery: 'browser', read: 'Hit', stale: true });
  } catch (error) { src.read = 'Ignored · ' + error.message; }
}

// If one feed disappears but others are live, retain that lab's known articles.
// Keep the partial flag and the real update time of the working feeds.
export function restoreArticles(current, previous, partial) {
  const known = new Set(current.items.map(i => i.link.split(/[?#]/)[0].replace(/\/$/, '')));
  const extra = previous.items.filter(i => partial.includes(i.lab) &&
    !known.has(i.link.split(/[?#]/)[0].replace(/\/$/, '')));
  current.items.push(...extra);
  current.items.sort((a, b) => b.time - a.time);
  return extra.length;
}

export function initSync({
  datasets,
  splash = null,
  renderDiagnostics = () => {},
  onWebdevEmpty = () => {},
  fetchFn = globalThis.fetch,
  storage = globalThis.localStorage,
  doc = globalThis.document,
  win = globalThis.window,
  now = () => Date.now(),
  setIntervalFn = globalThis.setInterval,
  select = s => doc.querySelector(s)
}) {
  function paintSource(key) {
    const src = datasets[key];
    if (src.data || key === 'harness' || key === 'news') src.apply(src.data);
    if (key === 'webdev' && !src.data) onWebdevEmpty();
    if (['github', 'webdev'].includes(key)) {
      const complete = [datasets.github, datasets.webdev].filter(s => s?.checked && !s.busy).length;
      const progress = select('#splash progress');
      if (progress) progress.value = complete;
      if (complete === 2 && splash?.open) splash.close();
    }
    renderDiagnostics();
  }

  async function refreshSource(key) {
    const src = datasets[key];
    if (src.busy) return;
    src.busy = true;
    src.checked = now();
    src.error = '';
    src.failed = false;
    src.request = {};
    const timing = src.request;
    const start = performance.now();
    renderDiagnostics();
    try {
      const response = await fetchFn('/api/' + key, { cache: 'no-store', signal: AbortSignal.timeout(22000) });
      timing.status = response.status;
      const text = await response.text();
      timing.ms = Math.round(performance.now() - start);
      timing.bytes = new TextEncoder().encode(text).length;
      if (!response.ok) {
        try { timing.failure = JSON.parse(text); } catch { /* Non-JSON error page */ }
        throw new Error('HTTP ' + response.status + ' · ' + (timing.failure?.error || 'Request failed'));
      }
      let meta, body;
      if (key === 'webdev' || key === 'github') {
        const header = response.headers.get('x-hub-meta');
        meta = header ? JSON.parse(decodeURIComponent(header)) : {};
        body = key === 'github' ? text : JSON.parse(text);
      } else if (key === 'news') {
        body = JSON.parse(text);
        const feeds = body.feeds || [];
        const modes = new Set(feeds.map(f => f.delivery));
        meta = {
          feeds,
          ttl: feeds.find(f => f.ttl)?.ttl,
          warning: feeds.find(f => f.warning)?.warning,
          delivery: modes.size === 1 ? feeds[0].delivery : modes.size ? 'mixed' : 'api',
          at: Math.max(...body.sources.map(s => s.at || 0))
        };
      } else {
        const { data, ...info } = JSON.parse(text);
        body = data;
        meta = info;
      }
      const data = src.parse(body);
      const at = meta.at || now();
      if (!Number.isFinite(at) || at <= 0) throw new Error('Invalid update timestamp');
      if (meta.stale && src.data && src.at > at) throw new Error(meta.error || 'Older Worker copy ignored');
      const partial = key === 'news' ? data.sources.filter(s => s.partial).map(s => s.lab) : [];
      if (partial.length && src.data) {
        meta.retained = restoreArticles(data, src.data, partial);
        if (meta.retained) meta.delivery = 'mixed';
      }
      Object.assign(src, { meta, data, at, partial, delivery: meta.delivery || 'api', stale: !!meta.stale });
      // Apply independently of storage quota. Keep the complete backup on partial refreshes.
      if (!meta.stale && !partial.length) {
        try {
          storage.setItem(storageKey(key), JSON.stringify({ at, body, meta }));
          src.write = 'Saved';
        } catch (error) { src.write = 'Skipped · ' + error.message; }
      } else src.write = 'Skipped · degraded response';
    } catch (error) {
      timing.ms ??= Math.round(performance.now() - start);
      src.error = error.message;
      src.stale = !!src.data;
      src.failed = !src.data;
      if (src.data && !['snapshot', 'browser'].includes(src.delivery)) src.delivery = 'memory';
      src.write = 'Skipped · request failed';
    } finally {
      src.busy = false;
      const degraded = src.stale || src.failed || src.partial?.length;
      src.failures = degraded ? (src.failures || 0) + 1 : 0;
      const ttl = Number.isFinite(src.meta?.ttl) ? src.meta.ttl : INTERVAL;
      const nextExpiry = src.meta?.feeds?.length ? Math.min(...src.meta.feeds.map(f => (f.at || src.at) + ttl)) : src.at + ttl;
      const due = Math.min(INTERVAL, Math.max(60000, nextExpiry - now()));
      const retry = Math.min(INTERVAL, 60000 * 2 ** Math.min(6, src.failures - 1));
      src.next = now() + (degraded ? retry : due);
      paintSource(key);
      doc.dispatchEvent(new Event('source-updated'));
    }
  }

  function checkSources(force = false) {
    if (doc.hidden && !force) return;
    for (const [key, src] of Object.entries(datasets)) {
      if (force || !src.next || now() >= src.next) refreshSource(key);
    }
  }

  for (const [key, src] of Object.entries(datasets)) {
    restoreSource(key, src, storage, now);
    if (src.data || key === 'news' || key === 'harness') src.apply(src.data);
  }
  const checkNowBtn = select('#check-now');
  if (checkNowBtn) checkNowBtn.onclick = () => checkSources(true);
  checkSources(true);
  setIntervalFn(() => checkSources(), 30000);
  doc.addEventListener('visibilitychange', () => checkSources());
  win.addEventListener('online', () => {
    for (const [key, src] of Object.entries(datasets)) if (src.failures) refreshSource(key);
  });

  return { refreshSource, checkSources };
}
