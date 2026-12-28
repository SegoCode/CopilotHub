# CopilotHub

<h3 align="center"><img src="media/demo.png"></h3>

<p align="center">
  <a href="#about">About</a> •
  <a href="#features">Features</a> •
  <a href="#quick-start--information">Quick Start & Information</a> •
  <a href="#download">Download</a>
</p>

## About
[![Top language](https://img.shields.io/github/languages/top/SegoCode/CopilotHub?style=flat-square)](https://github.com/SegoCode/CopilotHub)
[![Repository size](https://img.shields.io/github/repo-size/SegoCode/CopilotHub?style=flat-square&label=repo%20size)](https://github.com/SegoCode/CopilotHub)
[![Commit activity per year](https://img.shields.io/github/commit-activity/y/SegoCode/CopilotHub?style=flat-square&label=commits)](https://github.com/SegoCode/CopilotHub/graphs/commit-activity)
[![GitHub downloads](https://img.shields.io/github/downloads/SegoCode/CopilotHub/total?style=flat-square&label=downloads)](https://github.com/SegoCode/CopilotHub/releases)
[![License: PolyForm Noncommercial](https://img.shields.io/badge/License-PolyForm%20Noncommercial-blue?style=flat-square)](https://github.com/SegoCode/CopilotHub/blob/main/LICENSE)
[![Bitcoin BTC](https://img.shields.io/badge/buy_me_a_coffee-BTC-F7931A?style=flat-square&logo=bitcoin&logoColor=white)](https://github.com/SegoCode/SegoCode/discussions/2)

CopilotHub is a Cloudflare Workers web app that brings together GitHub Copilot model pricing, LMArena WebDev Elo ratings, the Harness Leaderboard, and an aggregated AI lab news feed (with a combined RSS endpoint) in one resilient dashboard.

## Features

- **Model pricing & prompt calculator**: Parses GitHub's official Copilot billing Markdown live, supports USD and AI credits, promotional offer expiry detection, tier matching, and custom input/output prompt cost estimation.
- **Arena WebDev & Harness Leaderboard**: Matches models against LMArena WebDev Elo scores and displays agent harness solve rates, trial costs, and benchmark filters.
- **AI lab news & combined RSS**: Aggregates OpenAI, Anthropic, Google, and xAI updates from RSS, Atom, and public news pages, exposed in-app and at `/api/news.xml`.
- **Resilient caching & diagnostics**: Independent per-source Worker cache (1h TTL, 7-day stale retention), browser storage fallback, built-in pricing snapshot, and an in-page Data status report.

## Quick Start & Information

Run locally from `code/` using Node.js 26 and `pnpm`:

```shell
cd code
pnpm dev
```

Run the offline test suite:

```shell
cd code
pnpm test
```

Validate or deploy the Cloudflare Worker bundle:

```shell
cd code
pnpm deploy:dry-run
pnpm deploy
```

> [!NOTE]
> See [docs/maintenance.md](docs/maintenance.md) for caching lifetimes, recovery behavior, and troubleshooting details.

## Download

Live deployment: [https://copilot-hub.segocode.workers.dev/](https://copilot-hub.segocode.workers.dev/)
Combined RSS feed: [https://copilot-hub.segocode.workers.dev/api/news.xml](https://copilot-hub.segocode.workers.dev/api/news.xml)

---
<p align="center"><a href="https://github.com/SegoCode/CopilotHub/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=SegoCode/CopilotHub" />
</a></p>
