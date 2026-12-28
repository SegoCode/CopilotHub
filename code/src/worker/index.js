import { cached, respond, HOUR } from './cache.js';
import { fetchGithubPricing, fetchArenaWebdev } from './pricing.js';
import { fetchHarness } from './harness.js';
import { fetchNews, syndicateRss } from './news.js';
import { fetchIcons, imageAsset } from './icons.js';

async function handleHubRoute(request, path) {
  try {
    const headers = { 'cache-control': 'no-store' };
    if (path === '/api/harness') return respond(await cached(request, 'harness', fetchHarness));
    if (path === '/api/icons') return respond(await cached(request, 'icons', fetchIcons, HOUR * 24));
    const result = await fetchNews(request);
    if (!result.items.length) return Response.json({ ...result, error: 'No dated posts available' }, { status: 503, headers });
    if (path === '/api/news.xml') {
      return new Response(syndicateRss(result, request), {
        headers: { ...headers, 'content-type': 'application/rss+xml; charset=utf-8' }
      });
    }
    return Response.json(result, { headers });
  } catch (e) {
    console.warn(path, e.message);
    return Response.json({ error: 'Source unavailable' }, { status: 503 });
  }
}

export default {
  async fetch(request) {
    const { pathname, searchParams } = new URL(request.url);
    if (!['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    // Static assets are served first. Only missing model icons reach this fallback.
    if (pathname.startsWith('/assets/') || pathname.startsWith('/api/logo/')) {
      return imageAsset(request, pathname, searchParams.get('v'));
    }
    if (pathname === '/api/github') return respond(await cached(request, 'github', fetchGithubPricing), 'markdown');
    if (pathname === '/api/webdev') return respond(await cached(request, 'webdev', fetchArenaWebdev), 'arena');
    if (['/api/harness', '/api/news', '/api/news.xml', '/api/icons'].includes(pathname)) {
      return handleHubRoute(request, pathname);
    }
    return new Response(null, { status: 404 });
  }
};
