# AGENTS.md

Moonloom is a configurable online store platform plus the operator Console (eStore Operations) that sells and runs it.
Read this before changing anything. Keep it short; add a rule only when it prevents a real mistake.

## How to build, test and run

The commands are deliberately not documented in this repository. `.github/workflows/` is the single source of truth:
`pr-checks.yml` shows how to install, lint, unit-test, build and run the browser tests, and `deploy-console.yml` shows
how the Console is published. Read the workflow, run the same steps, and do not add `scripts` to `package.json` or
write command lists into the README or other docs.

## Layout

- `api/`: the store's Cloudflare Worker (Hono). Request path is always route, then service, then repo (SQL).
  `storefront/` (shopper calls), `admin/` (back office calls), `shared/` (both).
- `web/`: the store's React app. `src/storefront`, `src/admin`, `src/shared`, plus `src/console` (the Console UI).
  `storefront` and `admin` never import each other; shared code lives in `shared/`. Lint enforces it.
- `console/`: the Console's Node server (`server/`), image (`Dockerfile`) and database migrations.
- `cloud/`: the Worker for the online (Cloudflare container) Console.
- `scripts/`: operator tooling (onboarding, subscriptions, seeding, migration, deploy). `scripts/lib/ops` is shared by the
  Console and the scripts and talks to each store's database through wrangler.
- `db/migrations/`: numbered SQL that runs on both D1 and Postgres. `db/checksums.json` locks released migrations.
- `site/`: the marketing website. `tests/`: `unit/`, `e2e/` (sections in `tests/e2e/sections`), `load/`.

## Rules

- **Version:** raise the version in `package.json` (and the lock file) with every change and add a `CHANGELOG.md` entry.
- **Migrations:** never edit a released migration. Add a new numbered file and update the checksum lock.
- **Owner role:** in the Console UI and any text a lower role can see (admin, sales partner), never mention the owner role
  or that an all-seeing role exists.
- **UI:** forms open as a sidebar panel, not a modal. Use the app's own components (Select, confirm dialog), never the
  browser's native `alert`, `confirm`, `prompt` or `<select>`.
- **No command hints:** user-facing text, errors and docs describe what to do in words, not shell commands.
- **Secrets:** never commit `.dev.vars`, tokens, keys or customer data (`customers/`, `wrangler.*.toml` for a customer).
  Do not ask for secrets in chat.
- **Style:** Prettier and ESLint settings are in the repo; match the surrounding code. Plain, specific wording in the UI.
  Write comments only for the reason behind something non-obvious.

## Testing expectations

- Every behaviour change needs a test: a unit test for rules, an e2e section for screens.
- E2E tests must pass on every run, in any order of re-running, with no state left behind. Wait on visible conditions,
  never fixed sleeps, and never rely on a previous test's leftovers.
- The browser limits each host to six connections. Anything slow that many screens fetch at once (for example per-store
  status through wrangler) must be queued, or other screens starve and tests flake.
- A leftover test server on port 8799 breaks the cache unit test. Make sure test servers are stopped afterwards.
- Run only the part you changed while working; run everything once before you finish.

## Delivering work

- Work on `develop`; never push to `main`. A person opens the pull request. The title uses conventional commits
  (`feat:`, `fix:`, `chore:` ...) with a lower-case subject.
- Do not commit or push until you are told what to include.
- Archives you hand over are `.tar.gz` and leave out `node_modules`, `.e2e-state`, `e2e-report`, build output and all
  git files (`.git`, `.github`, `.gitignore`, `.gitattributes`, `.githooks`).
