# Copilot Hub operations

Run the site from `code/` through Wrangler so the page and the data APIs share an origin.

```sh
cd code
pnpm dev
pnpm test
```

The tests run offline with Node.js 26 and its built-in test runner. They simulate upstream failures, concurrent requests, malformed responses, expiry, browser storage failures, reconnects and partial feeds.

## Project layout

- `code/src/worker/` — Cloudflare Worker (`index.js` router, `cache.js`, `pricing.js`, `harness.js`, `news.js`, `icons.js`)
- `code/public/` — Static browser app (`index.html`, `styles/main.css`, `js/*.js` ES modules, `assets/`)
- `code/tests/` — Offline Node.js test suite (`worker.test.mjs`, `sync.test.mjs`)

## Production

[Copilot Hub](https://copilot-hub.segocode.workers.dev/) and the [combined RSS feed](https://copilot-hub.segocode.workers.dev/api/news.xml) share one Worker named `copilot-hub`.

Run `pnpm deploy:dry-run` inside `code/` to validate the bundle and `pnpm deploy` to release it. Wrangler publishes only `code/public/` as static assets (`[assets] directory = "public"`), keeping Worker code, tests and configuration out of the public bundle.

Static files are served first. A missing versioned SVG under `/assets/` falls through to the Worker, which checks the icon CDN. Harness logos have their own proxy. The Worker has no storage bindings, scheduled triggers or custom domains. Version URLs, persisted observability, source map uploads and Logpush are disabled. The in-page diagnostics work independently.

## Reading Data status

The summary uses local time. The expanded rows and copied JSON use UTC. **Check now** asks the Worker for the latest available response and respects its cache lifetime. **Copy report** copies diagnostic metadata to the clipboard. It includes the upstream URLs, request timings, HTTP status codes, errors and parsing statistics.

| Field | Meaning |
| --- | --- |
| Last check | Time the browser began its most recent request |
| Last update | Time the Worker obtained the data, including the newest successful feed for the news group |
| Upstream requests | Retrieval that populated the cache, plus any failed refresh attempts reported by the Worker |
| Origin or Worker cache | Successful fetch or reuse of a valid Worker entry |
| Stale cache | An upstream refresh failed and the Worker retained an earlier result |
| Browser cache, Memory or Snapshot | A local fallback is in use |
| Mixed | Feeds used different delivery paths or the browser retained articles from a missing source |

## Automatic recovery

The Worker refreshes data on demand. Prices, Elo, Harness and each news feed have independent one-hour cache lifetimes. The icon catalog uses 24 hours. Worker copies can remain available for up to seven days, subject to eviction. Browser storage holds the last valid complete response for each dataset when permitted. A new visitor without a cached copy can still see the built-in GitHub snapshot if prices fail.

A visible page checks which sources are due every 30 seconds. A failed or partial response schedules retries after 1, 2, 4, 8, 16, 32 and then 60 minutes. Reconnecting triggers a retry for affected sources. Returning to a tab checks for overdue updates. Closing the page stops browser checks. RSS readers and other visitors can still trigger Worker refreshes. There is no scheduled job or external alerting.

| Integration | Automatic behavior | Persistent issue to investigate |
| --- | --- | --- |
| GitHub | Parse pricing tables by column name. Skip incomplete rows and keep the last good data on invalid responses. | New pricing units or table structure. Inspect skipped rows in Data status and `parseMd` in `public/js/pricing-parser.js`. |
| Arena | Read all result pages, select overall scores and match each model to its best variant. | Missing matches can be legitimate. Check the unmatched list and `arenaKey` in `public/js/pricing-parser.js`. |
| Harness | Try the public index, then its latest page data. Read names and logos from metadata. Rank complete runs by published solve rate, including valid zero scores. | Changes to the published aggregate format or the meaning of the score. Inspect `normalizeBoard` in `src/worker/harness.js`. |
| Lab news | Fetch each feed independently. Parse RSS, Atom or public news pages. Retain earlier articles for a missing lab where possible. | HTML changes on xAI or Anthropic, a changed feed URL or a source that stops publishing. Inspect `FEEDS` and `parsePosts` in `src/worker/news.js`. |
| Icons | Resolve names from the icon catalog and fall back to a generic symbol for missing images. | If the catalog moves, inspect `fetchIcons` and `imageAsset` in `src/worker/icons.js`. |

A successful retrieval only verifies that the source responded with usable data. Check the benchmark generation timestamp and original article dates when evaluating freshness. A permanent upstream schema change or a prolonged outage after cache eviction can still require a code or source update.
