export const HARNESS_BOARD_ORIGIN = 'https://harness-hub-harness-leaderboard.hf.space';

// Use the published aggregates, including the benchmark's averaging across models.
export function normalizeBoard({ leaderboard, config = {}, version, generated_at }) {
  const label = (value, fallback = '') => typeof value === 'string' && value.trim() ? value : fallback;
  const models = [], tests = new Map(), entries = new Map();
  for (const [id, group] of Object.entries(leaderboard)) {
    const meta = config.models?.[id];
    if (meta?.deprecated) continue;
    const all = group?.stages?.full?.efforts?._all?.harnesses;
    if (!all || !Object.keys(all).length) continue;
    models.push({ id, label: label(meta?.display, id) });
    for (const [key, h] of Object.entries(all)) {
      if (!h) continue;
      const info = config.harnesses?.[key] || {};
      if (!entries.has(key)) {
        const filename = info.logo;
        const logo = /^[\w.-]+\.(svg|png|webp|jpg)$/i.test(filename) ? '/api/logo/' + filename : null;
        entries.set(key, { id: key, name: label(info.display, key), vendor: label(info.vendor), logo, results: [] });
      }
      const entry = entries.get(key);
      for (const [test, m] of [['_all', h], ...Object.entries(h.benchmarks || {})]) {
        if (!m || !Number.isFinite(m.n_scored)) continue;
        tests.set(test, label(config.benchmarks?.[test]?.display, test));
        const complete = test === '_all' ? h.complete === true :
          (m.n_tasks_expected ? m.n_tasks >= m.n_tasks_expected : h.complete === true);
        entry.results.push({
          model: id, test, complete, scored: m.n_scored, passed: m.n_pass,
          rate: [m.macro, m.rate].find(v => Number.isFinite(v) && v >= 0 && v <= 1) ?? null,
          trial: Number.isFinite(m.cost_per_trial) ? m.cost_per_trial : null,
          versions: Array.isArray(h.versions) ? h.versions.filter(v => typeof v === 'string' || Number.isFinite(v)) : []
        });
      }
    }
  }
  const rows = [...entries.values()].filter(h => h.results.length);
  if (!rows.some(h => h.results.some(r => r.model === '_all' && r.test === '_all' && r.scored > 0 && Number.isFinite(r.rate)))) {
    throw new Error('Missing harness scores');
  }
  return { rows, models, tests: [...tests].map(([id, label]) => ({ id, label })), version, generated_at };
}

export async function fetchHarness(read) {
  try {
    return normalizeBoard(await read(HARNESS_BOARD_ORIGIN + '/api/index'));
  } catch (error) {
    const { rest, generated_at } = await read(HARNESS_BOARD_ORIGIN + '/api/latest');
    if (!/^\/page-data\/[\w.-]+\.json$/.test(rest)) throw new Error('Missing board');
    return { ...normalizeBoard({ ...await read(HARNESS_BOARD_ORIGIN + rest), generated_at }), fallbackReason: error.message };
  }
}
