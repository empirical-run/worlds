# <img src="apps/web/public/logo.svg" alt="" height="22"> worlds

Hosted, stateful worlds of the third-party services an app depends on, for testing apps and agents end to end. Slack, Jira, Linear and Google Drive; GitHub next.

A world is a Durable Object that holds the state of every service in it. Services in a world speak the real wire protocol (Web API, OAuth, signed event callbacks), so an app under test only needs its base URL pointed at the world.

Service behaviour comes from [emulate](https://github.com/vercel-labs/emulate) (`@emulators/*`). This repo adds hosting, persistence and the UI.

## Develop

```bash
pnpm install
cp services/world/.dev.vars.example services/world/.dev.vars
# world Worker on :8787, API on :8791 (shared local D1)
pnpm --filter @worlds/world exec wrangler d1 migrations apply worlds-db --local
pnpm --filter @worlds/world exec wrangler d1 execute worlds-db --local --file scripts/seed-smoke.sql
pnpm dev &
pnpm dev:api &
pnpm smoke
```

`pnpm smoke` runs the vitest smoke tests in `services/*/smoke/*.test.ts` against the local Workers, one file at a time (`WORLDS_API_URL` and `WORLDS_PORT` point them at other ports). `smoke/kit.ts` holds their shared helpers. Slack's creates a world through the API from a full spec, checks the spec landed (pinned ids and tokens, seeded threads, preinstalled bot), the world's access rules, installs the app over OAuth, posts an @mention as a user, replies as the bot and checks the signed `app_mention` callback. Jira's installs a Jira app over 3LO, registers a dynamic webhook and checks signed issue and comment deliveries.

`services/world` is the `worlds` Worker on `*.makeworlds.dev`. Every world is one `World` Durable Object holding the services it was created with (D1 `worlds.services`; a world has only the services its create body has a spec for). Each service of a world has its own host, `{id}-{service}.makeworlds.dev` with the id minus its `world_` prefix (`https://k2v9x0q1m4-slack.makeworlds.dev`, `http://k2v9x0q1m4-slack.localhost:8787` in dev), so services sit at the root like the real ones; the Worker checks the world exists in D1 and has that service before routing to its Durable Object. `services/slack` is the Slack service module (`SlackService`) and its UI (`ui/`). `wrangler dev` and `wrangler deploy` run `scripts/build-ui.mjs`, which builds every service with a `build:ui` script and copies its `ui/dist` to `dist/ui/<service>`; the world Worker serves a service's UI and `/assets/*` from there on that service's host. A new UI also needs its `ui/src` in `build.watch_dir` in `services/world/wrangler.jsonc`.

## Service behaviour

What each service supports, its URLs and its control routes are documented on the site: [makeworlds.dev/docs](https://makeworlds.dev/docs), from `apps/web/app/routes` (URLs and control routes are generated from the OpenAPI spec). Notes on the code:

- Slack is [emulate](https://github.com/vercel-labs/emulate)'s, patched in `patches/@emulators__slack@0.14.0.patch` (files with `app_mention`, `thumb_*`, a pinned `bot_token` kept through OAuth). File bytes live in their own chunked Durable Object keys, outside the world state, to stay under the 2 MB value limit. emulate's raw inspector is at `/_inspector`.
- Jira (`services/jira`), Linear (`services/linear`) and Google Drive (`services/google`) are written for this repo. Google covers the `drive.file` scope and the Picker only.

## Auth

Every `/api/*` request acts in one team. An API key acts in its own team. A signed-in makeworlds.dev session names the team with an `x-team-id` header, and must be a member of it; an API key may send the header too, but only with its own team. `GET /api/teams` and `POST /api/teams` (list and create your teams), and `GET /api/invites/{token}` and `POST /api/invites/{token}/accept` (open and accept an invite link, signed in), are the only routes that take no team. Owners create and revoke invite links at `/api/team/invites`; a link joins the team as a member, for anyone signed in, until it expires after 7 days. `DELETE /api/team/members/{userId}` removes a member (owners) or leaves the team (yourself); a team always keeps an owner. The team's own routes are `/api/team` and `/api/team/api-keys`. World hosts (`{id}-{service}.makeworlds.dev`) take the world's team from the world, with its API key or a member's session.

## Aliases

An alias is a fixed name for a world's hosts (`staging-slack.makeworlds.dev`), documented at [makeworlds.dev/docs](https://makeworlds.dev/docs#aliases).

- Routing: the world Worker resolves a host's first label as a world id when it is 10 characters long, otherwise as an alias (D1 `aliases`). Alias names are never 10 characters long.
- The API tells the `World` Durable Object its alias (`WorldsControl.setAlias`, the most recently moved alias when several point at one world), which drops its cached service runtimes so origins, including those in webhooks sent from alarms, use the alias's hosts.
- `services/world/smoke/aliases.test.ts` covers create, routing, move, history and delete.

## Specs

A world spec is the `POST /api/worlds` body (`WorldCreate` in [`makeworlds`](packages/makeworlds), the typed API client on npm). Keep an app's specs in the app's own repo, next to the code that depends on them. To create a world from a JSON spec file, with secrets as `${ENV}` placeholders:

```bash
WORLDS_API_KEY=wk_live_… node scripts/create-world.mjs path/to/spec.json
```

`services/slack/scripts/preview-mention.mjs` runs an @mention flow against Empirical's api-preview in a world whose spec has the Empirical app: it installs the app on Empirical over OAuth (redirect URI `http://localhost:3000/api/slack/oauth/callback` by default, which must be one of the spec's `redirect_urls`), creates a channel as alice, invites the bot, mentions it and waits for the reply. It needs `WORLDS_API_KEY`, `WORLD_ID` and the `empirical` CLI signed in to staging.

## Services

Each service (Slack, Jira, Linear, Google Drive) is a package in `services/<name>` with two entry points:

- `src/contract.ts`: zod-openapi schemas for its spec and state, the URLs a world gets, spec checks, a `starter` spec (what the makeworlds.dev create form sends), and the `/_worlds/<name>/*` control routes. A spec requires what a person would choose (a Slack team name, a Jira reporter); the service generates only ids, tokens and credentials, never other defaults. The service serves the same route objects with `OpenAPIHono`, so requests are validated against the published spec.
- `src/hosting.ts`: its runtime in the world's Durable Object (setup, state, fetch, alarms), its page rules (sign-in gate, UI page and assets), its error shape for requests the world Worker answers itself (an unknown or archived world), and any banner CSS its pages need.
- `smoke/<service>.test.ts`: its end-to-end vitest smoke test against `wrangler dev`.

`packages/services` lists them, with an entry point per side:

- `@worlds/services` lists the contracts. The API builds `World`, `WorldCreate`, `WorldCreated` and `WorldSpec` from it and adds every control route to `/api/openapi.json`, each with its world host as the server. It loads no service runtime code.
- `@worlds/services/hosting` lists the hosting, typed over the contract list, so a service with a contract but no hosting won't typecheck. The world worker runs whatever it lists.

`packages/contract` has what services share: the `ApiError` shape, `defineService`, `worldServer`, `userRef`, the validating router and (in `@worlds/contract/hosting`) the runtime types. Control routes take the team's API key or a makeworlds.dev session, name the acting user `user` (name or id), and answer errors as `{ "error": { "code", "message" } }`.

To add a service: write its package with `contract.ts` and `hosting.ts`, and add one line to each list in `packages/services`.

## Site

The site at https://makeworlds.dev is `apps/web`: React Router 8 (framework mode, SSR) on the `worlds-site` Worker, with sign-in under `/auth/*`. It forwards `/api/*` over a service binding to `apps/api` (Hono + zod-openapi, Worker `worlds-api`), which serves `/api/openapi.json`; `/docs/api` renders the reference from it, and the account page reads and writes through the API. Schema and migrations live in `packages/db` (`pnpm db:generate`). `pnpm dev:site` runs the site with the API on :8790; CI applies migrations, then deploys the world Worker, the API and the site.

## makeworlds

`packages/makeworlds` is the typed client on npm. Its types are generated from the API's routes, so they match it exactly:

```bash
pnpm --filter makeworlds generate
```

CI fails when `openapi.json` or `src/openapi.ts` is out of date.

Bump `version` in `package.json` in the commit that changes the API, and push to `main`. After CI deploys, `.github/workflows/publish-npm.yml` publishes any version that isn't on npm yet (npm trusted publishing, no token), tags it `makeworlds@<version>` and creates a GitHub release listing the commits since the last one. When the API changes without a bump, the run shows a warning. Don't publish from a laptop.

## Deploy

Worlds are served on the `*.makeworlds.dev/*` route (a proxied wildcard DNS record on the `makeworlds.dev` zone; the apex stays with the site). Pushes to `main` deploy through GitHub Actions (`.github/workflows/ci.yml`) after typecheck and the smoke test pass. The world Worker needs no secrets (Slack app credentials live in each world) and are kept across deploys. The workflow needs a `CLOUDFLARE_API_TOKEN` repo secret with Workers Scripts: Edit on the empirical.run account.

## License

[Apache 2.0](LICENSE)
