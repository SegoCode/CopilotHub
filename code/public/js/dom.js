export const THEME_KEY = 'copilot-hub:theme';
export const PAGE_SIZE = 10;

const messages = {
  "live": "Data status",
  "pending": "Updating…",
  "fallback": "Partial data",
  "until": "Until {date}",
  "provider": "Provider",
  "col.name": "Model",
  "col.cat": "Category",
  "col.input": "Input",
  "col.cached": "Cached input",
  "col.write": "Cache write",
  "col.output": "Output",
  "col.elo": "WebDev Elo",
  "col.cost": "Per prompt",
  "sort": "Sort by",
  "offer": "Offer",
  "expired": "Expired offer",
  "no.elo": "No Arena WebDev score",
  "top.noElo": "No scores for these models.",
  "top.noArena": "Arena data unavailable.",
  "top.empty": "No results",
  "calc.credit": "1 credit equals {credit} USD.",
  "h.model": "All models",
  "h.test": "All benchmarks",
  "h.name": "Harness",
  "h.scored": "Scored trials",
  "h.rate": "Solve rate",
  "h.trial": "Cost / trial",
  "h.incomplete": "Partial",
  "h.none": "No results for this combination.",
  "h.data": "Data from {d}",
  "news.all": "All",
  "news.partial": "Not updated · {list}",
  "news.none": "No news available from this source.",
  "hub.offline": "This section could not be loaded.",
  "hub.retry": "Retry",
  "hub.saved": "Showing data saved on {d}",
  "hub.loading": "Loading…",
};

export const tr = (key, params = {}) => (messages[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => {
  const value = params[name];
  return value instanceof Date ? value.toLocaleString('en-US') : value ?? '';
});

export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];
export const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
export const num = (v, min, max) => v.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: max });
export const formatK = n => (n >= 1e6 ? n / 1e6 + 'M' : n >= 1000 ? n / 1e3 + 'K' : n);
export const formatDate = d => d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

// Icon catalog is updated dynamically without maintaining a local provider list.
let iconIndex;

export function setIconIndex(data) {
  iconIndex = { version: data.version, names: new Set(data.names) };
}

export function logo(provider, model = '') {
  const slug = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const words = [model.split(/[ -]/)[0], provider, provider.split(' ')[0]].map(slug).filter(Boolean);
  const name = words.flatMap(w => [w + '-color', w]).find(n => iconIndex?.names.has(n));
  if (!name) return icon('layers');
  const url = '/assets/' + name + '.svg?v=' + iconIndex.version;
  return `<img src="${url}" class="${name.endsWith('-color') ? '' : 'mono-logo'}" alt="" referrerpolicy="no-referrer">`;
}

// Keep the same slot size when a provider logo fails to load.
export function initLogoFallback() {
  document.addEventListener('error', e => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.closest('.model,ol,.brand,.loading,.news-source,#n-lab')) {
      img.outerHTML = icon('layers');
    }
  }, true);
}

// Five equal steps across distinct values of each catalog column.
// Leaderboards and tables share the scale, even with active filters.
export function scaleFor(values, higherIsBetter = false) {
  const sorted = [...new Set(values.filter(Number.isFinite))].sort((a, b) => higherIsBetter ? b - a : a - b);
  return new Map(sorted.map((v, i) => [v, sorted.length === 1 ? 2 : Math.floor(5 * i / sorted.length)]));
}

// Slice only after filtering, sorting and computing ranks across the whole result.
export function createPager(selector, repaint) {
  const button = $(selector);
  const section = button.closest('.hub-section');
  const counter = section.querySelector('.counter');
  let limit = PAGE_SIZE, total = 0, previous;
  button.onclick = event => {
    const collapse = limit >= total;
    const start = limit;
    limit = collapse ? PAGE_SIZE : limit + PAGE_SIZE;
    repaint();
    if (collapse) section.scrollIntoView();
    // Keyboard users should continue at the new results, not skip over them.
    if (event.detail === 0) {
      const rows = document.getElementById(button.getAttribute('aria-controls'));
      const next = collapse ? section.querySelector('h2') : rows.children[start];
      if (next) {
        if (!next.matches('a')) next.tabIndex = -1;
        next.focus({ preventScroll: true });
      }
    }
  };
  return {
    page(items, filters) {
      const key = JSON.stringify(filters);
      if (key !== previous) limit = PAGE_SIZE;
      previous = key;
      total = items.length;
      counter.textContent = total > limit ? limit + ' / ' + total : total;
      counter.setAttribute('aria-label', Math.min(total, limit) + ' of ' + total + ' results');
      button.hidden = total <= PAGE_SIZE;
      button.dataset.collapse = limit >= total;
      button.innerHTML = (limit >= total ? 'Show less' : 'Show more') + icon('down');
      return items.slice(0, limit);
    },
    reveal(index) {
      if (index < limit) return;
      limit = Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE;
      repaint();
    }
  };
}
