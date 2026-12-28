// Single source of truth: GitHub's pricing Markdown (live -> cache -> snapshot).
// Providers, columns, tiers, categories, statuses, notes, notices, offers and credit value come from the doc.
const cells = line => line.split('|').slice(1, -1).map(c => c.trim());

const usd = value => {
  const amount = value.match(/\$\s*([\d.,]+)/)?.[1];
  const parsed = Number(amount?.replaceAll(',', ''));
  return Number.isFinite(parsed) ? parsed : null;
};

// Promotional/discount/temporary pricing text. If it carries a date ("through December 31, 2026",
// "until 2027-03-31", "31 March 2027") it is displayed and marked expired once passed.
export function offer(text) {
  if (!/promotion|promo\b|discount|% off|limited[- ]time|introductory|special pric|reduced pric|temporar/i.test(text)) return null;
  const d = new Date(text.match(/(?:through|until|till|ends?(?: on)?|expires?(?: on)?)\s+([A-Z][a-z]+ \d{1,2},? \d{4}|\d{1,2} [A-Z][a-z]+ \d{4}|\d{4}-\d{2}-\d{2})/i)?.[1] ?? NaN);
  return isNaN(d) ? { until: null, expired: false } : { until: d, expired: Date.now() > d.getTime() + 864e5 };
}

export const offerOf = model => model.notes.map(offer).find(Boolean);

export function parseMd(md) {
  const foot = {};
  for (const [, id, text] of md.matchAll(/^\[\^([^\]]+)\]:\s*(.+)$/gm)) foot[id] = text.trim();
  const doc = { credit: parseFloat(md.match(/1 AI credits? = \$([\d.]+)/i)?.[1]) || null, providers: [], rows: [], info: [], skipped: 0 };
  const seen = new Set();
  let h2 = '', h3 = '', block = [];

  const addInfo = (title, b) => {
    const key = b.text ?? b.items.join('\n');
    if (!title || seen.has(key)) return;
    seen.add(key);
    if (doc.info.at(-1)?.title !== title) doc.info.push({ title, blocks: [] });
    doc.info.at(-1).blocks.push(b);
  };

  // Pricing table = has model, input and output columns; all other columns are optional.
  const table = (lines, sec) => {
    const head = cells(lines[0]).map(h => h.toLowerCase());
    const at = re => head.findIndex(h => re.test(h));
    const i = {
      name: at(/^model/), status: at(/status/), cat: at(/categor/), tier: at(/^tier/), thr: at(/threshold/),
      input: at(/^input/), cached: at(/^cached/), write: at(/cache write/), output: at(/^output/)
    };
    if (i.name < 0 || i.input < 0 || i.output < 0) return;
    doc.providers.push(sec);
    for (const r of lines.slice(1).filter(l => !/^\|[\s:|-]+\|$/.test(l)).map(cells)) {
      if (r.every(c => !c)) continue;
      const get = k => (i[k] < 0 ? '' : r[i[k]] ?? '');
      const row = {
        provider: sec, name: get('name').replace(/\[\^[^\]]*\]/g, '').trim(), status: get('status'), cat: get('cat') || '—',
        tier: get('tier'), thr: get('thr'), input: usd(get('input')), cached: usd(get('cached')), write: usd(get('write')), output: usd(get('output')),
        notes: [...r.join(' ').matchAll(/\[\^([^\]]+)\]/g)].map(m => foot[m[1]]).filter(Boolean),
      };
      if (!row.name || !Number.isFinite(row.input) || !Number.isFinite(row.output)) { doc.skipped++; continue; }
      doc.rows.push(row);
    }
  };

  const flush = () => {
    const lines = block; block = [];
    if (!lines.length) return;
    const sec = h3 || h2;
    if (lines[0].startsWith('|')) return table(lines, sec);
    if (lines[0].startsWith('>')) {
      const text = lines.map(l => l.replace(/^>\s?/, '')).join(' ').trim();
      const kind = (text.match(/^\\?\[!(\w+)\\?\]/)?.[1] ?? 'note').toLowerCase();
      return addInfo(sec, { kind, text: text.replace(/^\\?\[!\w+\\?\]\s*/, '') });
    }
    if (/^[*-]\s/.test(lines[0])) return addInfo(sec, { kind: 'list', items: lines.map(l => l.replace(/^[*-]\s+/, '')) });
    addInfo(sec, { kind: 'p', text: lines.join(' ') });
  };

  for (const line of md.replace(/\r/g, '').split('\n')) {
    const h = line.match(/^(#{1,3})\s+(.*)/);
    if (h) {
      flush();
      if (h[1].length === 1) h2 = h3 = '';
      else if (h[1].length === 2) { h2 = h[2].trim(); h3 = ''; }
      else h3 = h[2].trim();
      continue;
    }
    if (!line.trim() || /^\[\^[^\]]+\]:/.test(line)) { flush(); continue; }
    block.push(line);
  }
  flush();
  if (Object.keys(foot).length) doc.info.push({ title: 'Footnotes', blocks: Object.values(foot).map(text => ({ kind: 'p', text })) });

  // Match promotional notices to named models; longest names first so "GPT-5.4 mini" doesn't match "GPT-5.4".
  const names = [...new Set(doc.rows.map(r => r.name))].sort((a, b) => b.length - a.length);
  for (const b of doc.info.flatMap(s => s.blocks)) {
    const text = b.text ?? b.items.join(' ');
    if (!offer(text)) continue;
    let rest = text;
    for (const n of names) {
      if (!rest.includes(n)) continue;
      rest = rest.split(n).join('\u0000');
      for (const r of doc.rows) if (r.name === n && !r.notes.includes(text)) r.notes.push(text);
    }
  }
  if (!doc.rows.length) throw new Error('No valid pricing rows in GitHub Markdown');
  return doc;
}

// A model may have multiple tiers (e.g. long context): select the one matching the reference prompt input.
export function fits(thr, n) {
  const m = String(thr).match(/([<>≤≥]=?)\s*([\d.]+)\s*([KM]?)/i);
  if (!m) return true;
  const v = m[2] * ({ K: 1e3, M: 1e6 }[m[3].toUpperCase()] ?? 1);
  return { '≤': n <= v, '<=': n <= v, '≥': n >= v, '>=': n >= v, '<': n < v, '>': n > v }[m[1]];
}

export function toModels(doc, inputTokens) {
  const by = new Map();
  for (const r of doc.rows) {
    const id = `${r.provider}|${r.name}`;
    by.set(id, [...(by.get(id) ?? []), r]);
  }
  return [...by].map(([id, g]) => ({ ...(g.find(r => fits(r.thr, inputTokens)) ?? g[0]), id, tiers: g.length }));
}

// Normalize LMArena/GitHub model names to a common key: strip parens, dates, effort suffixes; "4-7" -> "4.7".
export const arenaKey = s => s.toLowerCase().replace(/\(.*?\)/g, '').trim().replace(/-\d{6,8}\b/g, '').replace(/(\d)-(\d)/g, '$1.$2')
  .replace(/(-(max|xhigh|high|medium|low|minimal|\d+k))+$/, '').replace(/[^a-z0-9.]/g, '');

// Extract only the reasoning/effort mode from an Arena variant label.
export const arenaMode = s => [...s.matchAll(/\(([^)]+)\)/g)].flatMap(m => m[1].split(','))
  .map(t => t.trim()).filter(t => /^(max|xhigh|high|medium|low|minimal|(?:non-)?thinking|reasoning|instant)$/i.test(t)).join(' · ');
