# CopilotHub

<h3 align="center"><img src="media/demo.png"></h3>

<p align="center">
  <a href="#about">About</a> •
  <a href="#features">Features</a> •
  <a href="#quick-start--information">Quick Start & Information</a>
</p>

## About
[![Top language](https://img.shields.io/github/languages/top/SegoCode/CopilotHub?style=flat-square)](https://github.com/SegoCode/CopilotHub)
[![Repository size](https://img.shields.io/github/repo-size/SegoCode/CopilotHub?style=flat-square&label=repo%20size)](https://github.com/SegoCode/CopilotHub)
[![Commit activity per year](https://img.shields.io/github/commit-activity/y/SegoCode/CopilotHub?style=flat-square&label=commits)](https://github.com/SegoCode/CopilotHub/graphs/commit-activity)
[![AI: Vibe Coding](https://img.shields.io/badge/AI-Vibe%20Coding-007ec6?style=flat-square)](https://github.com/SegoCode/CopilotHub)
[![License: PolyForm Noncommercial](https://img.shields.io/badge/License-PolyForm%20Noncommercial-blue?style=flat-square)](https://github.com/SegoCode/CopilotHub/blob/main/LICENSE)
[![Bitcoin BTC](https://img.shields.io/badge/buy_me_a_coffee-BTC-F7931A?style=flat-square&logo=bitcoin&logoColor=white)](https://github.com/SegoCode/SegoCode/discussions/2)

CopilotHub is a Cloudflare Workers web app that brings together GitHub Copilot model pricing, LMArena WebDev Elo ratings, the Harness Leaderboard, and an aggregated AI lab news feed (with a combined RSS endpoint) in one resilient dashboard.

## Features

- Live GitHub Copilot model pricing in USD or AI credits with custom prompt cost calculator.
- LMArena WebDev Elo scores and Harness Leaderboard solve rates with benchmark filters.
- Aggregated AI lab news (OpenAI, Anthropic, Google, xAI) with a combined `/api/news.xml` RSS feed.
- Per-source edge caching, browser fallback, built-in pricing snapshot, and in-page diagnostics.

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
> Live site: [https://copilot-hub.segocode.workers.dev/](https://copilot-hub.segocode.workers.dev/) · Combined RSS: [https://copilot-hub.segocode.workers.dev/api/news.xml](https://copilot-hub.segocode.workers.dev/api/news.xml)
> See [docs/maintenance.md](docs/maintenance.md) for caching lifetimes, recovery behavior, and troubleshooting details.

---
<p align="center"><a href="https://github.com/SegoCode/CopilotHub/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=SegoCode/CopilotHub" />
</a></p>
