# Moonloom

A configurable online store platform, and the operator Console that sells and runs it as a service (eStore Operations).

One codebase serves any kind of store: fashion, electronics, restaurants, pharmacies and more. Shoppers browse and check
out online, staff use the back office, branches use a point-of-sale till, and the operator manages every store from the
Console.

## What is inside

- **Store app**: a React storefront and admin (`web/`) served by a Cloudflare Worker API (`api/`).
- **Console**: the operator's app for onboarding stores, subscriptions, billing and support (`console/`, `web/src/console`).
- **Database**: Cloudflare D1 or Postgres, with numbered migrations (`db/`).
- **Marketing site**: `site/`.
- **Tests**: unit tests (`tests/unit`) and a browser suite (`tests/e2e`).

## Tech

React 18, Vite, Hono, Cloudflare Workers, D1 / Postgres, Playwright.

## Contributing

Work happens on `develop`; changes reach `main` through a pull request. The pull request checks (title, lint, unit tests,
browser tests) and the deployment are defined in `.github/workflows/`.

Guidance for AI coding agents is in [`AGENTS.md`](AGENTS.md). Release notes are in [`CHANGELOG.md`](CHANGELOG.md).

## License

Private. All rights reserved.
