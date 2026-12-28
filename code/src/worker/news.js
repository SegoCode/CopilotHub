import { cached } from './cache.js';

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

function plain(s = '') {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (raw, key) => {
      if (key[0] !== '#') return Object.hasOwn(ENTITIES, key) ? ENTITIES[key] : raw;
      const n = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return n <= 0x10ffff ? String.fromCodePoint(n) : raw;
    }).replace(/\s+/g, ' ').trim();
}

function parseRss(xml) {
  const items = [];
  for (const [, , item] of xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const date = item.match(/<(?:pubDate|published|dc:date)>([^<]+)/i)?.[1] || item.match(/<updated>([^<]+)/i)?.[1];
    const time = Date.parse(date);
    if (Number.isFinite(time)) items.push({ item, time });
  }
  // Large archives have thousands of entries. Decode only the newest valid posts.
  items.sort((a, b) => b.time - a.time);
  return items;
}

function rssArticle({ item, time }) {
  const title = plain(item.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
  const link = plain(item.match(/<link\b[^>]*>([^<]+|<!\[CDATA\[[\s\S]*?\]\]>)<\/link>/i)?.[1] ||
    item.match(/<link\b(?![^>]*rel=["'](?:self|enclosure)["'])[^>]*href=["']([^"']+)["']/i)?.[1]);
  return { title, link, time };
}

// Some labs have no RSS. Read the public post lists embedded in their news pages.
// Parse JSON only, never evaluate the scripts.
function parsePosts(html) {
  const items = [];
  let records = '';
  for (const [, json] of html.matchAll(/<script[^>]*>self\.__next_f\.push\((\[1,"[\s\S]*?"\])\)<\/script>/g)) {
    try { records += JSON.parse(json)[1]; } catch { /* Skip non-JSON chunks. */ }
  }
  for (const line of records.split('\n')) {
    if (!line.includes('publishDate') && !line.includes('publishedOn')) continue;
    try {
      JSON.parse(line.slice(line.indexOf(':') + 1), (key, p) => {
        const date = p?.publishDate || p?.publishedOn;
        const slug = p?.slug?.current || p?.slug;
        if (date && typeof slug === 'string' && typeof p.title === 'string' &&
            (!p.articleType || p.articleType === 'news')) {
          items.push({ title: p.title, link: '/news/' + slug, date });
        }
        return p;
      });
    } catch { /* Text and module records are not post data. */ }
  }
  if (items.length) return items;
  // Fallback to visible, dated headlines if the embedded data format changes.
  for (const [, body] of html.matchAll(/<(?:li|article)\b[^>]*>([\s\S]*?)<\/(?:li|article)>/gi)) {
    const link = body.match(/href="(\/news\/[^"]+)"/i)?.[1];
    const date = body.match(/<time[^>]*>([^<]+)<\/time>/i)?.[1];
    const title = plain(body.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/i)?.[1]);
    if (link && date && title) items.push({ link, title, date });
  }
  for (const [, link, body] of html.matchAll(/<a\b[^>]*href="(\/news\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const date = body.match(/<time[^>]*datetime="([^"]+)"/i)?.[1];
    const labels = Array.from(body.matchAll(/<span[^>]*>([^<>]+)<\/span>/gi), m => plain(m[1]));
    if (date && labels.length >= 2) items.push({ link, title: labels[1], date });
  }
  return items;
}

// Only these origins are queried by the Worker. Cache each source independently.
const FEEDS = [
  ['xAI', 'https://grok.com/news', parsePosts],
  ['OpenAI', 'https://openai.com/news/rss.xml'],
  ['Anthropic', 'https://www.anthropic.com/news', parsePosts],
  ['Anthropic', 'https://claude.com/resources/articles/rss.xml'],
  ['Google', 'https://blog.google/products/gemini/rss/'],
  ['Google', 'https://blog.google/technology/ai/rss/']
];

async function fetchFeed([lab, url, parse = parseRss], read) {
  const articles = [];
  for (const raw of parse(await read(url, 'text'))) {
    const { title, link, date, time = Date.parse(date) } = parse === parseRss ? rssArticle(raw) : raw;
    if (!Number.isFinite(time) || typeof title !== 'string' || !title.trim() || !link) continue;
    const target = URL.parse(link, url);
    if (target?.protocol !== 'https:') continue;
    articles.push({ lab, title, link: target.href, time });
    if (parse === parseRss && articles.length === 24) break;
  }
  if (!articles.length) throw new Error('No dated posts');
  return articles.sort((a, b) => b.time - a.time).slice(0, 24);
}

export async function fetchNews(request) {
  const results = await Promise.all(FEEDS.map(async feed => {
    const [lab, url] = feed;
    return { lab, url, format: feed[2] ? 'HTML' : 'RSS', ...await cached(request, url, read => fetchFeed(feed, read)) };
  }));
  const articles = new Map();
  const sources = new Map();
  for (const { lab, data = [], at, stale, delivery } of results) {
    const source = sources.get(lab) || { lab, at: 0, partial: false };
    source.at = Math.max(source.at, at || 0);
    if (stale || delivery === 'unavailable') source.partial = true;
    sources.set(lab, source);
    for (const item of data) {
      const key = item.link.split(/[?#]/)[0].replace(/\/$/, '');
      if (!articles.has(key)) articles.set(key, item);
    }
  }
  const reports = results.map(({ data, ...stats }) => ({ ...stats, count: data?.length || 0 }));
  return { feeds: reports, sources: [...sources.values()], items: [...articles.values()].sort((a, b) => b.time - a.time) };
}

export function syndicateRss({ items }, request) {
  const xml = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const link = new URL('/#news', request.url);
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Copilot Hub</title><link>${xml(link.href)}</link><description>AI lab news</description>
${items.map(i => `<item><title>${xml(i.lab + ' · ' + i.title)}</title><category>${xml(i.lab)}</category><link>${xml(i.link)}</link><guid>${xml(i.link)}</guid><pubDate>${new Date(i.time).toUTCString()}</pubDate></item>`).join('\n')}
</channel></rss>`;
}
