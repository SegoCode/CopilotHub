import { HARNESS_BOARD_ORIGIN } from './harness.js';

export async function fetchIcons(read) {
  const data = await read('https://unpkg.com/@lobehub/icons-static-svg@latest/icons/?meta');
  const names = data.files.map(f => f.path.match(/^\/icons\/([a-z0-9-]+)\.svg$/)?.[1])
    .filter(s => s && !s.endsWith('-text'));
  if (!names.length || !/^\d+\.\d+\.\d+$/.test(data.version)) throw new Error('Invalid icon index');
  return { version: data.version, names };
}

// Keep SVGs in image contexts and restrict requests to the two published catalogues.
export async function imageAsset(request, path, version) {
  const model = /^\d+\.\d+\.\d+$/.test(version) && path.match(/^\/assets\/([a-z0-9-]+\.svg)$/);
  const harness = path.match(/^\/api\/logo\/([\w.-]+\.(?:svg|png|webp|jpg))$/i);
  if (!model && !harness) return new Response(null, { status: 404 });
  const key = new URL(path, request.url);
  if (model) key.searchParams.set('v', version);
  const cache = caches.default;
  const hit = await cache.match(key).catch(() => null);
  if (hit) return hit;
  const source = model
    ? 'https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@' + version + '/icons/' + model[1]
    : HARNESS_BOARD_ORIGIN + '/static/logos/' + harness[1];
  try {
    const asset = await fetch(source, { signal: AbortSignal.timeout(6500) });
    const type = asset.headers.get('content-type')?.split(';')[0];
    if (asset.ok && ['image/svg+xml', 'image/png', 'image/webp', 'image/jpeg'].includes(type)) {
      const response = new Response(asset.body, {
        headers: {
          'content-type': type,
          'cache-control': 'public, max-age=86400',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          'x-content-type-options': 'nosniff'
        }
      });
      await cache.put(key, response.clone()).catch(() => {});
      return response;
    }
  } catch { /* A failed logo is replaced by the generic glyph in the browser. */ }
  return new Response(null, { status: 404 });
}
