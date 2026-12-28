import {
  $, $$, esc, icon, tr, num, formatDate,
  logo, setIconIndex, scaleFor, createPager
} from './dom.js';

// Extra sections load independently of pricing and never hold up the splash screen.
export function initHub({ datasets, splash, onRetry, onIconsUpdated }) {
  const links = $$('.sections a');
  function highlight() {
    const top = $('header').getBoundingClientRect().bottom + 48;
    const active = links.filter(a => $(a.hash).getBoundingClientRect().top <= top).at(-1) || links[0];
    links.forEach(a => {
      if (a === active) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
  }
  addEventListener('scroll', highlight, { passive: true });
  new ResizeObserver(highlight).observe(document.body);

  // An anchor may be reached before either table has rows. Keep it aligned
  // through the first load, unless the visitor has already started navigating.
  let destination = links.find(link => link.hash === location.hash)?.hash;
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
    addEventListener(type, () => { destination = null; }, { once: true, passive: true });
  }
  function alignInitialSection() {
    if (!destination || splash.open) return;
    $(destination).scrollIntoView();
    highlight();
    if (!datasets.harness.busy && !datasets.news.busy) destination = null;
  }
  splash.addEventListener('close', alignInitialSection);

  const h = { model: '_all', test: '_all', sort: 'rate', dir: -1 };
  const n = { lab: '' };
  const harnessPages = createPager('#h-more', renderHarness);
  const newsPages = createPager('#n-more', renderNews);

  function options(selector, items, selected) {
    const el = $(selector);
    el.replaceChildren(...items.map(([id, text]) => new Option(text, id)));
    el.value = selected;
    el.parentElement.querySelector('span').textContent = el.selectedOptions[0]?.text || '';
  }

  function showState(id, key, empty = false) {
    const el = $(id);
    const src = datasets[key];
    el.hidden = false;
    if (!src.data) {
      el.innerHTML = src.failed
        ? tr('hub.offline') + ' <button data-retry="' + key + '">' + tr('hub.retry') + '</button>'
        : tr('hub.loading');
    } else if (empty) el.textContent = tr(key === 'news' ? 'news.none' : 'h.none');
    else if (src.stale) el.textContent = tr('hub.saved', { d: new Date(src.at) });
    else if (src.partial?.length) el.textContent = tr('news.partial', { list: src.partial.join(', ') });
    else el.hidden = true;
  }

  const columns = ['rate', 'name', 'scored', 'trial'];
  function renderHarness() {
    const board = datasets.harness.data;
    if (!board) return showState('#h-state', 'harness');
    for (const key of ['model', 'test']) {
      const list = board[key + 's'].filter(e => e.id !== '_all').map(e => [e.id, e.label]);
      if (!list.some(([k]) => k === h[key])) h[key] = '_all';
      options('#h-' + key, [['_all', tr('h.' + key)], ...list], h[key]);
    }
    const menu = columns.flatMap(key => [1, -1].map(dir => [key + ':' + dir, tr('h.' + key) + (dir === 1 ? ' ↑' : ' ↓')]));
    options('#h-order', menu, h.sort + ':' + h.dir);
    $$('[data-h-sort]').forEach(button => {
      const key = button.dataset.hSort, on = key === h.sort;
      button.parentElement.setAttribute('aria-sort', on ? h.dir === 1 ? 'ascending' : 'descending' : 'none');
      button.innerHTML = tr('h.' + key) + icon(on ? 'arrow' : 'sort');
    });

    const rows = board.rows.flatMap(entry => {
      const result = entry.results.find(r => r.model === h.model && r.test === h.test);
      return result ? [{ ...entry, ...result }] : [];
    });
    $('#h-date').textContent = [
      board.version && 'v' + board.version,
      tr('h.data', { d: formatDate(new Date(board.generated_at || datasets.harness.at)) })
    ].filter(Boolean).join(' · ');
    $('#h-box').hidden = !rows.length;
    showState('#h-state', 'harness', !rows.length);

    const ranked = rows.filter(r => r.complete && r.scored > 0 && Number.isFinite(r.rate)).sort((a, b) => b.rate - a.rate);
    const positions = new Map();
    const eligible = new Set(ranked);
    ranked.forEach((r, i) => { if (!positions.has(r.rate)) positions.set(r.rate, i + 1); });
    const scales = {};
    for (const key of ['rate', 'trial']) scales[key] = scaleFor(ranked.map(r => r[key]), key === 'rate');
    const number = v => Number.isFinite(v) ? '$' + num(v, 4, 4) : '—';
    const integer = v => Number.isFinite(v) ? v.toLocaleString('en-US') : '—';
    const compare = (a, b) => {
      const x = a[h.sort], y = b[h.sort];
      if (x == null || y == null) return (x == null) - (y == null);
      return h.dir * (typeof x === 'string' ? x.localeCompare(y) : x - y);
    };
    rows.sort((a, b) => Number(eligible.has(b)) - Number(eligible.has(a)) || compare(a, b) || a.name.localeCompare(b.name));
    $('#h-rows').innerHTML = harnessPages.page(rows, h).map(r => {
      const place = eligible.has(r) ? positions.get(r.rate) : null;
      const mark = /^\/api\/logo\/[\w.-]+$/.test(r.logo) ? `<img loading="lazy" referrerpolicy="no-referrer" alt="" src="${esc(r.logo)}">` : icon('layers');
      const version = esc(r.versions.join(', ') || '—');
      const cell = (key, content) => `<td data-l="${tr('h.' + key)}" data-step="${place && scales[key]?.get(r[key]) != null ? scales[key].get(r[key]) : ''}">${content}</td>`;
      const rate = Number.isFinite(r.rate) ? `<div class="rate"><span class="track"><i style="width:${Math.max(0, Math.min(100, r.rate * 100))}%"></i></span><strong>${num(100 * r.rate, 2, 2)}%</strong></div>` : '—';
      return `<tr>
        <td class="rank">${place ? String(place).padStart(2, '0') : '—'}</td>
        <td><div class="model"><span class="logo">${mark}</span><div>${esc(r.name)}<small>${esc(r.vendor)}${r.complete ? '' : ' · ' + tr('h.incomplete')}</small></div></div></td>
        <td class="version">${version}</td>
        ${cell('scored', integer(r.scored))}
        ${cell('trial', number(r.trial))}
        ${cell('rate', rate)}
      </tr>`;
    }).join('');
  }

  function renderNews() {
    const data = datasets.news.data;
    if (!data) return showState('#n-state', 'news');
    if (!data.sources.some(s => s.lab === n.lab)) n.lab = '';
    $('#n-lab').innerHTML = ['', ...data.sources.map(s => s.lab)].map(lab =>
      `<button data-lab="${esc(lab)}" aria-pressed="${lab === n.lab}">${lab ? logo(lab) + esc(lab) : tr('news.all')}</button>`).join('');
    const articles = data.items.filter(i => !n.lab || i.lab === n.lab);
    $('#n-box').hidden = !articles.length;
    showState('#n-state', 'news', !articles.length);
    $('#news-list').innerHTML = newsPages.page(articles, n.lab).map(article => {
      const source = article.lab;
      const published = new Date(article.time);
      return `<a class="news-story" href="${esc(article.link)}" rel="noopener noreferrer" target="_blank">
        <span class="news-source">${logo(source)}${esc(source)}</span>
        <span class="headline">${esc(article.title)}</span>
        <time datetime="${published.toISOString()}">${formatDate(published)}</time>${icon('external')}
      </a>`;
    }).join('');
  }

  $('#n-lab').onclick = e => {
    const button = e.target.closest('[data-lab]');
    if (!button) return;
    n.lab = button.dataset.lab;
    renderNews();
    $('#n-lab [aria-pressed=true]').focus({ preventScroll: true });
  };
  for (const key of ['model', 'test']) $('#h-' + key).onchange = e => { h[key] = e.target.value; renderHarness(); };
  $('#h-order').onchange = e => {
    const [key, dir] = e.target.value.split(':');
    h.sort = key; h.dir = Number(dir); renderHarness();
  };
  for (const button of $$('[data-h-sort]')) button.onclick = () => {
    const key = button.dataset.hSort;
    h.dir = h.sort === key ? -h.dir : ['rate', 'scored'].includes(key) ? -1 : 1;
    h.sort = key;
    renderHarness();
  };
  document.addEventListener('click', e => {
    const key = e.target.closest('[data-retry]')?.dataset.retry;
    if (key) onRetry(key);
  });

  datasets.harness = {
    label: 'Harness Leaderboard', symbol: 'layers', format: 'JSON',
    parse(board) {
      if (!Array.isArray(board?.models) || !Array.isArray(board.tests) || !Array.isArray(board.rows)) {
        throw new Error('Invalid harness dataset');
      }
      const rows = board.rows.filter(r => typeof r?.name === 'string' && typeof r.vendor === 'string' &&
        (!r.logo || typeof r.logo === 'string') && Array.isArray(r.results) &&
        r.results.every(v => Array.isArray(v?.versions) && (v.rate == null || Number.isFinite(v.rate) && v.rate >= 0 && v.rate <= 1)));
      if (!rows.some(row => row.results.some(v => v.model === '_all' && v.test === '_all' && v.scored > 0 && Number.isFinite(v.rate)))) {
        throw new Error('Missing aggregate solve rates');
      }
      for (const list of [board.models, board.tests]) {
        if (!list.every(v => typeof v?.id === 'string' && typeof v.label === 'string')) throw new Error('Invalid benchmark labels');
      }
      return { ...board, rows };
    },
    apply: renderHarness,
    summary(board) { return board.rows.length + ' agents · ' + board.tests.filter(t => t.id !== '_all').length + ' benchmarks'; },
    metrics(board) {
      return [
        ['Release', board.version],
        ['Generated', board.generated_at],
        ['Alternate endpoint', board.fallbackReason],
        ['Score', 'Macro average or published solve rate'],
        ['Configurations', board.rows.reduce((total, r) => total + r.results.length, 0)]
      ];
    }
  };

  datasets.news = {
    label: 'Lab news', symbol: 'news-icon', format: 'RSS + HTML',
    parse(payload) {
      if (!Array.isArray(payload?.items) || !payload.sources?.length ||
          !payload.sources.every(s => typeof s?.lab === 'string' && Number.isFinite(s.at))) {
        throw new Error('Invalid news sources');
      }
      const items = payload.items.filter(a => typeof a?.title === 'string' && typeof a.lab === 'string' &&
        typeof a.link === 'string' && /^https:\/\//.test(a.link) && Number.isFinite(new Date(a.time).getTime()));
      if (!items.length) throw new Error('Missing dated posts');
      return { ...payload, items };
    },
    apply: renderNews,
    summary(data) { return data.items.length + ' articles · ' + data.sources.length + ' labs'; },
    metrics(data) { return [['Latest post', new Date(data.items[0].time).toISOString()], ['Combined feed', '/api/news.xml']]; }
  };

  datasets.icons = {
    label: 'Icon library', symbol: 'grid', format: 'JSON',
    parse(data) {
      if (!/^\d+\.\d+\.\d+$/.test(data?.version) || !Array.isArray(data.names) ||
          !data.names.length || !data.names.every(name => typeof name === 'string')) {
        throw new Error('Invalid icon index');
      }
      return data;
    },
    apply(data) {
      setIconIndex(data);
      onIconsUpdated();
      renderNews();
    },
    summary(data) { return data.names.length + ' icons · v' + data.version; },
    metrics() { return [['Provider', '@lobehub/icons-static-svg'], ['Fallback', 'Bundled assets or generic glyph']]; }
  };

  document.addEventListener('source-updated', alignInitialSection);
}
