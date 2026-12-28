// One Worker cache entry per independent origin. Keep the last validated result
// beyond its refresh interval so upstream failures need not empty the table.
export const HOUR = 3600000;
const RETENTION = 7 * 24 * HOUR;
const pending = new Map();

export async function cached(request, key, load, ttl = HOUR) {
  const url = new URL('/__copilot-hub/v3/' + encodeURIComponent(key), request.url);
  const cache = caches.default;
  let prior, warning;
  try {
    const hit = await cache.match(url);
    if (hit) prior = await hit.json();
    if (!prior?.data || !Number.isFinite(prior.at) || Date.now() - prior.at >= RETENTION) prior = null;
  } catch { warning = 'Worker cache read failed'; }
  if (prior && Date.now() - prior.at < ttl) return { ...prior, delivery: 'cache' };
  // Coalesce concurrent refreshes within this isolate.
  if (pending.has(url.href)) return pending.get(url.href);
  const trace = [];
  async function read(targetUrl, format = 'json') {
    const step = { url: targetUrl, at: Date.now() };
    trace.push(step);
    try {
      const res = await fetch(targetUrl, { signal: AbortSignal.timeout(9000) });
      step.status = res.status;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const bytes = await res.arrayBuffer();
      step.bytes = bytes.byteLength;
      const body = new TextDecoder().decode(bytes);
      return format === 'json' ? JSON.parse(body) : body;
    } catch (error) {
      step.error = error.message.slice(0, 140);
      throw error;
    } finally { step.ms = Date.now() - step.at; }
  }
  async function refresh() {
    try {
      const data = await load(read);
      const packet = { data, at: Date.now(), ttl, trace };
      try {
        await cache.put(url, Response.json(packet, { headers: { 'Cache-Control': 'public, max-age=' + RETENTION / 1000 } }));
      } catch { warning = 'Worker cache write failed'; }
      return { ...packet, delivery: 'origin', warning };
    } catch (error) {
      const problem = { error: error.message.slice(0, 160), attempts: trace };
      if (prior) return { ...prior, ...problem, stale: true, delivery: 'stale' };
      return { ...problem, ttl, delivery: 'unavailable', warning };
    }
  }
  const task = refresh().finally(() => pending.delete(url.href));
  pending.set(url.href, task);
  return task;
}

// Preserve the existing API bodies for the Markdown and Arena consumers.
export function respond(packet, format = 'json') {
  const { data, ...meta } = packet;
  const headers = { 'cache-control': 'no-store' };
  if (data == null) return Response.json(meta, { status: 503, headers });
  if (format === 'json') return Response.json(packet, { headers });
  headers['x-hub-meta'] = encodeURIComponent(JSON.stringify(meta));
  if (format === 'arena') return Response.json(data, { headers });
  headers['content-type'] = 'text/markdown; charset=utf-8';
  return new Response(data, { headers });
}
