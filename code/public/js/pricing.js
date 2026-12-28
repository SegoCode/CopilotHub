import {
  $, $$, esc, icon, tr, num, formatK, formatDate,
  logo, scaleFor, createPager, THEME_KEY
} from './dom.js';
import { parseMd, toModels, offerOf, arenaKey, arenaMode } from './pricing-parser.js';

const DEFAULT_PROMPT = { inp: 100000, out: 2000 };
const CATEGORIES = ['Lightweight', 'Versatile', 'Powerful'];
const catRank = c => CATEGORIES.includes(c) ? CATEGORIES.indexOf(c) : CATEGORIES.length;

export function initPricing({ datasets, snapshot }) {
  const PROMPT = { ...DEFAULT_PROMPT };
  const state = { q: '', provider: '', category: '', unit: 'usd', sort: { key: 'elo', dir: -1 }, sel: null };
  let DOC = { rows: [] }, MODELS = [], ARENA = {};

  const cost = m => (PROMPT.inp * m.input + PROMPT.out * m.output) / 1e6;
  const arena = m => ARENA[arenaKey(m.name)];
  const inCr = () => state.unit === 'cr' && DOC.credit;
  const cr = v => num(Math.round((v / DOC.credit) * 10) / 10, 0, 1) + ' cr';
  const price = v => (inCr() ? cr(v) : '$' + num(v, 2, 3));
  const money = v => (inCr() ? num(v / DOC.credit, 3, 3) + ' cr' : '$' + num(v, 3, 3));
  const hl = s => {
    const query = state.q.trim(), i = query ? s.toLowerCase().indexOf(query.toLowerCase()) : -1;
    if (i < 0) return esc(s);
    return esc(s.slice(0, i)) + `<mark>${esc(s.slice(i, i + query.length))}</mark>` + esc(s.slice(i + query.length));
  };

  function visible() {
    const query = state.q.trim().toLowerCase();
    const rows = MODELS.filter(m => (!state.provider || state.provider === m.provider) &&
      (!state.category || state.category === m.cat) &&
      (!query || `${m.name} ${m.provider} ${m.cat}`.toLowerCase().includes(query)));
    const { key, dir } = state.sort;
    if (!key) return rows;
    const val = m => key === 'cost' ? cost(m) : key === 'elo' ? arena(m)?.elo : key === 'cat' ? catRank(m.cat) : m[key];
    return rows.sort((a, b) => {
      const x = val(a), y = val(b);
      if (x == null || y == null) return (x == null) - (y == null);
      return (typeof x === 'string' ? x.localeCompare(y, 'en', { numeric: true }) : x - y) * dir;
    });
  }

  // Tooltip for offer / footnote notes
  const tooltip = $('#offer-info');
  let anchor;
  function hideNote() {
    anchor?.removeAttribute('aria-describedby');
    anchor = null;
    tooltip.hidden = true;
  }
  function showNote(button) {
    hideNote();
    anchor = button;
    button.setAttribute('aria-describedby', tooltip.id);
    tooltip.textContent = button.dataset.note;
    tooltip.hidden = false;
    const box = button.getBoundingClientRect();
    const left = Math.max(12, Math.min(box.left, innerWidth - tooltip.offsetWidth - 12));
    const top = box.bottom + 10 + tooltip.offsetHeight < innerHeight ? box.bottom + 10 : box.top - tooltip.offsetHeight - 10;
    tooltip.style.left = left + 'px';
    tooltip.style.top = Math.max(10, top) + 'px';
  }
  for (const type of ['pointerover', 'focusin', 'click']) {
    document.addEventListener(type, e => {
      const note = e.target.closest('[data-note]');
      if (note) showNote(note);
      else if (type !== 'pointerover') hideNote();
    });
  }
  document.addEventListener('pointerout', e => {
    if (anchor && e.target === anchor && e.pointerType === 'mouse') hideNote();
  });
  document.addEventListener('focusout', e => { if (e.target === anchor) hideNote(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') hideNote(); });
  addEventListener('scroll', () => {
    if (!anchor) return;
    if (anchor.matches(':hover')) showNote(anchor);
    else hideNote();
  });
  addEventListener('resize', hideNote);

  function buildScales() {
    const scales = {};
    for (const key of ['input', 'cached', 'write', 'output', 'cost', 'elo']) {
      const values = MODELS.map(m => key === 'elo' ? arena(m)?.elo : key === 'cost' ? cost(m) : m[key]);
      scales[key] = scaleFor(values, key === 'elo');
    }
    return scales;
  }

  function renderBoards(rows = visible(), scales = buildScales()) {
    const rated = rows.filter(arena).sort((a, b) => arena(b).elo - arena(a).elo);
    const cheap = [...rows].sort((a, b) => cost(a) - cost(b)).slice(0, 5);
    const floor = rated.length ? arena(rated.at(-1)).elo : 0;
    const ceiling = rated.length ? arena(rated[0]).elo : 0;
    function board(items, isElo) {
      const steps = isElo ? scales.elo : scales.cost;
      return items.map((m, i) => {
        const value = isElo ? arena(m).elo : cost(m);
        const width = isElo ? (ceiling === floor ? 100 : 10 + 90 * (value - floor) / (ceiling - floor))
          : 100 * value / (cost(cheap.at(-1)) || 1);
        return `<li><button data-pick="${esc(m.id)}" title="${esc(m.name)} · ${esc(m.provider)}" aria-pressed="${m.id === state.sel}">
          <span class="rank">0${i + 1}</span>${logo(m.provider, m.name)}<span class="name">${esc(m.name)}</span>
          <span class="track"><i style="width:${width.toFixed(2)}%"></i></span>
          <b data-step="${steps.get(value)}">${isElo ? value : money(value)}</b></button></li>`;
      }).join('');
    }
    const empty = key => `<li class="empty">${tr(key)}</li>`;
    const loading = !datasets.webdev.checked && !Object.keys(ARENA).length;
    $('#elo-board').innerHTML = board(rated.slice(0, 5), true) || empty(!rows.length ? 'top.empty' :
      loading ? 'pending' : Object.keys(ARENA).length ? 'top.noElo' : 'top.noArena');
    const digits = Math.max(0, ...cheap.map(m => money(cost(m)).length));
    $('#cost-board').style.setProperty('--number-width', (digits * .62) + 'em');
    $('#cost-board').innerHTML = board(cheap, false) || empty('top.empty');
  }

  function renderRow(m, min, scales) {
    const a = arena(m), o = offerOf(m), c = cost(m);
    const expiry = o?.until && !o.expired ? tr('until', { date: formatDate(o.until) }) + '\n' : '';
    const note = m.notes.length ? `<button class="note" data-note="${esc(expiry + m.notes.join('\n'))}">${o ? tr(o.expired ? 'expired' : 'offer') : '*'}</button>` : '';
    const meta = [hl(m.provider), esc(m.status), m.tiers > 1 ? esc(m.thr) : ''].filter(Boolean).join(' · ');
    const cell = (key, content, value = m[key]) => `<td data-step="${scales[key].get(value) ?? ''}" data-l="${tr('col.' + key)}">${content}</td>`;
    const rate = key => cell(key, m[key] == null ? '<span class="muted">—</span>' : price(m[key]));
    const level = catRank(m.cat);
    const elo = a ? `<span class="score" title="${esc(a.variant)}">${a.elo}</span><small>${esc(arenaMode(a.variant))}</small>`
      : `<span class="muted" title="${tr('no.elo')}">—</span>`;
    const ratio = min > 0 ? (c / min).toFixed(1) + '×' : '';
    return `<tr data-id="${esc(m.id)}" class="${state.sel === m.id ? 'selected' : ''}">
      <td><div class="model"><span class="logo">${logo(m.provider, m.name)}</span><div>${hl(m.name)}${note}<small title="${esc(m.tier)}">${meta}</small></div></div></td>
      <td><span class="category level-${level}"><i></i>${hl(m.cat)}</span></td>
      ${rate('input')}${rate('cached')}${rate('write')}${rate('output')}
      ${cell('elo', elo, a?.elo)}${cell('cost', `<strong>${money(c)}</strong><small>${ratio}</small>`, c)}
    </tr>`;
  }

  function filterOptions(id, label, values, key) {
    const select = $('#' + id);
    if (!values.includes(state[id])) state[id] = '';
    select.replaceChildren(new Option(tr(label), ''));
    for (const value of values) {
      const count = MODELS.filter(m => m[key] === value).length;
      select.add(new Option(value + ' (' + count + ')', value));
    }
    select.value = state[id];
    select.parentElement.querySelector('span').textContent = state[id] || tr(label);
    select.parentElement.classList.toggle('active', !!state[id]);
  }

  const q = $('#q');
  const modelPages = createPager('#model-more', render);

  function render() {
    filterOptions('provider', 'provider', [...new Set(MODELS.map(m => m.provider))], 'provider');
    filterOptions('category', 'col.cat', [...new Set(MODELS.map(m => m.cat))].sort((a, b) => catRank(a) - catRank(b)), 'cat');
    const rows = visible();
    const min = Math.min(...rows.map(cost));
    hideNote();
    const scales = buildScales();
    const page = modelPages.page(rows, [state.q, state.category, state.provider, state.sort]);
    $('#rows').innerHTML = page.map(m => renderRow(m, min, scales)).join('');
    $('#empty').hidden = !!rows.length;
    $('#clear').hidden = !q.value;
    const order = $('#order');
    order.replaceChildren(new Option(tr('sort'), ''));
    $$('[data-sort]').forEach(b => {
      const key = b.dataset.sort, on = key === state.sort.key;
      const label = tr('col.' + key);
      b.parentElement.setAttribute('aria-sort', on ? (state.sort.dir === 1 ? 'ascending' : 'descending') : 'none');
      b.innerHTML = label + icon(on ? 'arrow' : 'sort');
      for (const dir of [1, -1]) order.add(new Option(label + (dir === 1 ? ' ↑' : ' ↓'), key + ':' + dir));
    });
    order.value = state.sort.key ? state.sort.key + ':' + state.sort.dir : '';
    order.previousElementSibling.textContent = order.selectedOptions[0].text;
    $$('[data-unit]').forEach(b => {
      b.disabled = b.dataset.unit === 'cr' && !DOC.credit;
      b.setAttribute('aria-pressed', b.dataset.unit === (inCr() ? 'cr' : 'usd'));
    });
    $('#prompt-label').textContent = formatK(PROMPT.inp) + ' in · ' + formatK(PROMPT.out) + ' out';
    $('#credit').textContent = DOC.credit ? tr('calc.credit', { credit: '$' + DOC.credit }) : '';
    renderBoards(rows, scales);
  }

  const root = document.documentElement;
  function setTheme(theme) {
    root.dataset.theme = theme;
    $('#theme').innerHTML = icon(theme === 'dark' ? 'sun' : 'moon');
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* Session-only theme */ }
  }
  function select(id, scroll = true) {
    state.sel = state.sel === id && !scroll ? null : id;
    $$('#rows tr').forEach(row => row.classList.toggle('selected', row.dataset.id === state.sel));
    $$('[data-pick]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pick === state.sel));
    if (scroll) modelPages.reveal(visible().findIndex(m => m.id === id));
    if (scroll) $('#rows .selected')?.scrollIntoView({ block: 'nearest' });
  }
  function reset() {
    state.provider = state.category = state.q = q.value = '';
    state.sel = null;
    render();
  }
  function fillPrompt(values) {
    for (const key of ['inp', 'out']) $('#prompt-form').elements[key].value = values[key];
  }

  $('#prompt-form').onsubmit = e => {
    e.preventDefault();
    for (const key of ['inp', 'out']) PROMPT[key] = e.target.elements[key].valueAsNumber;
    MODELS = toModels(DOC, PROMPT.inp);
    render();
    $('#prompt-dialog').close();
  };
  $('#default-prompt').onclick = () => fillPrompt(DEFAULT_PROMPT);
  $('#theme').onclick = () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#clear').onclick = () => { state.q = q.value = ''; render(); q.focus(); };
  q.oninput = () => { state.q = q.value; render(); };
  $$('.filter select').forEach(el => el.onchange = () => { state[el.id] = el.value; render(); });
  $('#order').onchange = e => {
    const [key, dir] = e.target.value.split(':');
    state.sort = { key, dir: Number(dir) || 1 };
    render();
  };

  document.addEventListener('click', e => {
    const el = e.target.closest('button,tr[data-id]');
    if (!el) return;
    const d = el.dataset;
    if (d.dialog) {
      el.closest('dialog')?.close();
      if (d.dialog === 'prompt-dialog') fillPrompt(PROMPT);
      $('#' + d.dialog).showModal();
    } else if ('close' in d) el.closest('dialog').close();
    else if ('reset' in d) reset();
    else if (d.pick) select(d.pick);
    else if (d.id) select(d.id, false);
    else if (d.unit) { state.unit = d.unit; render(); }
    else if (d.tab) {
      $('.boards').dataset.mobile = d.tab;
      $$('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b === el));
    } else if (d.sort) {
      const s = state.sort, first = d.sort === 'elo' ? -1 : 1;
      if (s.key !== d.sort) state.sort = { key: d.sort, dir: first };
      else if (s.dir === first) s.dir = -first;
      else state.sort = { key: null, dir: 1 };
      render();
    }
  });

  datasets.github = {
    label: 'GitHub pricing', symbol: 'coins', format: 'Markdown',
    parse: parseMd,
    apply(doc) {
      DOC = doc;
      MODELS = toModels(doc, PROMPT.inp);
      for (const key of ['provider', 'category']) {
        if (!MODELS.some(m => m[key === 'category' ? 'cat' : key] === state[key])) state[key] = '';
      }
      render();
    },
    summary: () => MODELS.length + ' models · ' + DOC.rows.length + ' price tiers',
    metrics: () => [
      ['Providers', new Set(MODELS.map(m => m.provider)).size],
      ['Promotions', MODELS.filter(offerOf).length],
      ['Rows skipped', DOC.skipped],
      ['Credit value', DOC.credit ? '$' + DOC.credit : 'Unknown']
    ]
  };

  datasets.webdev = {
    label: 'Arena WebDev', symbol: 'trophy', format: 'JSON',
    parse(rows) {
      const best = Object.create(null);
      if (!Array.isArray(rows)) throw new Error('Invalid Arena dataset');
      for (const row of rows) {
        if (typeof row?.model_name !== 'string' || !Number.isFinite(row.rating)) continue;
        const key = arenaKey(row.model_name);
        if (key && (!best[key] || row.rating > best[key].elo)) {
          best[key] = { elo: Math.round(row.rating), variant: row.model_name };
        }
      }
      if (!Object.keys(best).length) throw new Error('No valid WebDev scores');
      return best;
    },
    apply(best) { ARENA = best; render(); },
    summary: () => MODELS.filter(arena).length + ' of ' + MODELS.length + ' models matched',
    metrics: () => [
      ['Unique ratings', Object.keys(ARENA).length],
      ['Selection', 'Highest Elo per normalized model name'],
      ['Unmatched', MODELS.filter(m => !arena(m)).map(m => m.name).join(', ') || 'None']
    ]
  };

  setTheme(root.dataset.theme);
  try {
    const gh = datasets.github;
    gh.data = gh.parse(snapshot.textContent);
    gh.at = Date.parse(snapshot.dataset.date);
    gh.delivery = 'snapshot';
    gh.apply(gh.data);
  } catch (error) { datasets.github.snapshotError = error.message; }

  return {
    render,
    renderBoards,
    getState: () => ({ doc: DOC, models: MODELS, hasArenaMatch: () => MODELS.some(arena) })
  };
}
