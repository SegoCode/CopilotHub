// Run offline with node --test tests/*.test.mjs
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cached, HOUR } from '../src/worker/cache.js';
import { normalizeBoard } from '../src/worker/harness.js';
import worker from '../src/worker/index.js';

const originalFetch = globalThis.fetch, originalCache = globalThis.caches;
const endpoint = path => new Request('https://example.test/api/' + path);
const api = path => worker.fetch(endpoint(path), {});

beforeEach(() => {
  const store = new Map();
  globalThis.caches = {
    default: {
      match: async url => store.get(url.href)?.clone(),
      put: async (url, response) => store.set(url.href, response)
    }
  };
  globalThis.fetch = async () => { throw new Error('Offline'); };
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  globalThis.caches = originalCache;
});

test('a fresh response is reused, a failed refresh preserves its timestamp for up to seven days', async t => {
  let now = 1700000000000, requests = 0;
  t.mock.method(Date, 'now', () => now);
  const load = () => cached(endpoint('a'), 'a', async () => {
    if (++requests > 1) throw new Error('Unreachable');
    return { items: [1] };
  });
  const [first, concurrent] = await Promise.all([load(), load()]);
  assert.deepEqual(first.data, concurrent.data);
  assert.equal(first.delivery, 'origin');
  assert.equal((await load()).delivery, 'cache');
  assert.equal(requests, 1);
  now += HOUR;
  const stale = await load();
  assert.equal(stale.at, first.at);
  assert.equal(stale.stale, true);
  assert.equal(stale.error, 'Unreachable');
  now += 7 * 24 * HOUR;
  assert.equal((await load()).delivery, 'unavailable');
});

test('Worker cache write failure still returns fresh data', async () => {
  caches.default.put = async () => { throw new Error('full'); };
  const packet = await cached(endpoint('a'), 'a', async () => [1]);
  assert.deepEqual(packet.data, [1]);
  assert.match(packet.warning, /write failed/);
});

const fixture = {
  leaderboard: {
    _all: {
      stages: {
        full: {
          efforts: {
            _all: {
              harnesses: {
                alpha: { n_scored: 5, n_pass: 0, rate: 0, complete: true },
                beta: { n_scored: 5, n_pass: 4, macro: 0.7, rate: 0.8, complete: true },
                gamma: { n_scored: 5, rate: 1, complete: false }
              }
            }
          }
        }
      }
    }
  }
};

test('new agents need neither price data nor logos, and zero is a valid solve rate', () => {
  const { rows } = normalizeBoard(fixture);
  assert.deepEqual(rows.map(r => r.results[0].rate), [0, 0.7, 1]);
  assert.equal(rows[0].logo, null);
  assert.equal(rows[0].name, 'alpha');
  assert.equal(rows[2].results[0].complete, false);
  assert.throws(() => normalizeBoard({ leaderboard: {} }), /scores/);
});

test('Harness switches to the published page data after a primary endpoint failure', async () => {
  globalThis.fetch = async url => {
    if (url.endsWith('/api/latest')) return Response.json({ rest: '/page-data/current.json' });
    if (url.endsWith('/page-data/current.json')) return Response.json(fixture);
    return new Response('', { status: 502 });
  };
  const packet = await (await api('harness')).json();
  assert.equal(packet.data.rows.length, 3);
  assert.deepEqual(packet.trace.map(s => s.status), [502, 200, 200]);
});

test('corrupt pricing and incomplete Arena pagination do not replace good entries', async () => {
  globalThis.fetch = async url => url.includes('github') ? new Response('<html>unavailable</html>') :
    Response.json({ num_rows_total: 2, rows: url.endsWith('offset=0') ? [{ row: { category: 'overall', rating: 1500, model_name: 'Demo' } }] : [] });
  assert.equal((await api('github')).status, 503);
  assert.equal((await api('webdev')).status, 503);
  globalThis.fetch = async () => new Response('| Model | Input | Output |\n|---|---|---|\n| Example | $1 | $2 |');
  assert.equal((await api('github')).status, 200);
});

test('RSS and Atom survive a lab outage, merge duplicate links and produce valid escaped RSS', async () => {
  globalThis.fetch = async url => {
    if (url.includes('openai.com')) return new Response('<item><title>A &amp; B</title><link>https://example.test/a</link><pubDate>2026-01-01</pubDate></item>');
    if (url.includes('blog.google')) return new Response('<entry><title>Other</title><link href="https://example.test/b"/><published>2026-02-01</published></entry>');
    return new Response('', { status: 503 });
  };
  const result = await (await api('news')).json();
  assert.deepEqual(result.items.map(i => i.title), ['Other', 'A & B']);
  assert.ok(result.sources.some(s => s.partial));
  assert.ok(result.feeds.some(f => f.attempts?.[0].status === 503));
  assert.match(await (await api('news.xml')).text(), /A &amp; B/);
});

test('a missing static icon can use the versioned catalog and unknown paths stay private', async () => {
  let fetched;
  globalThis.fetch = async url => {
    fetched = url;
    return new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } });
  };
  const get = path => worker.fetch(new Request('https://example.test' + path), {});
  assert.equal((await get('/assets/new-logo.svg?v=1.2.3')).status, 200);
  assert.equal(fetched, 'https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@1.2.3/icons/new-logo.svg');
  assert.equal((await get('/assets/new-logo.svg?v=invalid')).status, 404);
  assert.equal((await get('/src/worker/index.js')).status, 404);
});

test('a long unsorted RSS archive keeps its newest valid articles', async () => {
  const archive = Array.from({ length: 55 }, (_, i) =>
    `<item><title>Article ${i}</title><link>https://example.test/${i}</link><pubDate>${new Date(2026, 0, i + 1).toUTCString()}</pubDate></item>`).join('');
  globalThis.fetch = async url => url.includes('openai.com') ? new Response(archive) : new Response('', { status: 503 });
  const { items } = await (await api('news')).json();
  assert.equal(items.length, 24);
  assert.equal(items[0].title, 'Article 54');
  assert.equal(items.at(-1).title, 'Article 31');
});
