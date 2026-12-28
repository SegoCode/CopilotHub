// Exercise the browser scheduler with a simulated clock, storage and HTTP layer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { initSync } from '../public/js/sync.js';

const tick = () => new Promise(resolve => setImmediate(resolve));

async function setup(dataset, request, storage) {
  let now = 1700000000000;
  const events = {};
  const src = { apply() {}, parse: data => data };
  const doc = {
    hidden: false,
    addEventListener(key, fn) { events[key] = fn; },
    dispatchEvent() {},
    querySelector: () => ({})
  };
  const win = {
    addEventListener(key, fn) { events[key] = fn; }
  };
  initSync({
    datasets: { [dataset]: src },
    fetchFn: request,
    storage,
    doc,
    win,
    now: () => now,
    setIntervalFn(fn) { events.interval = fn; },
    select: () => ({})
  });
  await tick();
  return { src, events, document: doc, advance: ms => { now += ms; events.interval(); } };
}

test('blocked storage does not discard good data, retries back off and reconnect recovers', async () => {
  let calls = 0;
  const http = async () => {
    calls++;
    if (calls === 2 || calls === 3) return new Response('', { status: 503 });
    return Response.json({ data: { revision: calls }, delivery: 'origin' });
  };
  const storage = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('full'); }
  };
  const { src, advance, events, document } = await setup('icons', http, storage);
  assert.equal(src.data.revision, 1);
  assert.match(src.write, /full/);
  document.hidden = true;
  advance(3600000);
  assert.equal(calls, 1);
  document.hidden = false;
  events.visibilitychange();
  await tick();
  assert.equal(src.delivery, 'memory');
  assert.equal(src.data.revision, 1);
  assert.equal(src.next - src.checked, 60000);
  advance(60000);
  await tick();
  assert.equal(src.next - src.checked, 120000);
  events.online();
  await tick();
  assert.equal(src.failures, 0);
  assert.equal(src.data.revision, 4);
});

test('a failed lab retains its articles while working feeds update and the full backup stays intact', async () => {
  const saved = { at: 1699990000000, body: { items: [{ lab: 'A', link: 'https://a.com', time: 1 }] } };
  const storage = {
    getItem: () => JSON.stringify(saved),
    setItem: () => { throw new Error('unexpected write'); }
  };
  const { src } = await setup('news', async () => Response.json({
    items: [{ lab: 'B', link: 'https://b.com', time: 2 }],
    sources: [{ lab: 'A', partial: true, at: 0 }, { lab: 'B', at: 1700000000000 }]
  }), storage);
  assert.equal(src.meta.retained, 1);
  assert.equal(src.delivery, 'mixed');
  assert.equal(src.data.items.map(i => i.lab).join(','), 'B,A');
  assert.equal(src.write, 'Skipped · degraded response');
});
