# <img src="apps/web/public/logo.svg" alt="" height="22"> Worlds

Hosted, stateful copies of the services your app depends on, for testing apps and agents end to end. Point your app at a world instead of Slack, Jira, Linear or Google Drive: it speaks the same APIs, OAuth flows and signed webhooks, so your code doesn't change.

[Docs](https://makeworlds.dev/docs) · [API reference](https://makeworlds.dev/docs/api) · [TypeScript client](https://makeworlds.dev/docs/client)

## Get started

Create an API key in [Settings](https://makeworlds.dev/settings), then create a world. This one has a Slack workspace with your app installed in `#general`:

```bash
curl -X POST https://makeworlds.dev/api/worlds \
  -H "Authorization: Bearer $WORLDS_API_KEY" \
  -H "content-type: application/json" \
  -d '{
    "name": "My first world",
    "services": {
      "slack": {
        "team": { "name": "Acme", "domain": "acme" },
        "users": [{ "name": "alice", "real_name": "Alice Tester", "email": "alice@acme.test" }],
        "channels": [{ "name": "general", "members": ["alice"] }],
        "apps": [{
          "manifest": {
            "display_information": { "name": "My app" },
            "oauth_config": { "scopes": { "bot": ["app_mentions:read", "chat:write"] } },
            "settings": {
              "event_subscriptions": {
                "request_url": "https://example.com/slack/events",
                "bot_events": ["app_mention"]
              }
            }
          },
          "install": { "installer": "alice", "channels": ["general"] }
        }]
      }
    }
  }'
```

Use the world's URLs in place of the real service's. With `@slack/web-api`:

```ts
const client = new WebClient(token, {
  slackApiUrl: world.services.slack.api_url,
});
```

Then drive the world from your tests with [`makeworlds`](https://www.npmjs.com/package/makeworlds). Posting as alice sends your app the `app_mention` event:

```ts
import { createClient } from "makeworlds";

const slack = createClient({
  apiKey: process.env.WORLDS_API_KEY,
  baseUrl: world.services.slack.ui_url,
});
const bot = world.services.slack.spec.apps[0].install.bot_user_id;

await slack.POST("/_worlds/slack/act", {
  body: {
    user: "alice",
    method: "chat.postMessage",
    args: { channel: "general", text: `<@${bot}> hello` },
  },
});
```

## Services

| Service                                                   | A world has                                                                               |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [Slack](https://makeworlds.dev/docs/slack)                | A workspace with users, channels and apps from Slack manifests; OAuth, Web API and events |
| [Jira](https://makeworlds.dev/docs/jira)                  | A Jira Cloud site with 3LO apps, REST API v3 and dynamic webhooks                         |
| [Linear](https://makeworlds.dev/docs/linear)              | A workspace with OAuth apps, GraphQL and app user webhooks                                |
| [Google Drive](https://makeworlds.dev/docs/google-picker) | Google accounts with My Drive, the `drive.file` scope and the Google Picker               |

A world is a Cloudflare Durable Object that holds the state of every service in it, and each service answers on its own host. Slack comes from [emulate](https://github.com/vercel-labs/emulate); the others are written here.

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

[CONTRIBUTING.md](CONTRIBUTING.md) covers how services, the API and the site fit together, and how to add a service.

## License

[Apache 2.0](LICENSE)
