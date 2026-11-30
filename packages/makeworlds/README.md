# makeworlds

A typed client for the [Worlds](https://makeworlds.dev) API: hosted, stateful worlds of the services your app depends on (Slack first), for testing apps and agents end to end.

```bash
npm install makeworlds
```

```ts
import { createClient, type SlackSpec } from "makeworlds";

const worlds = createClient({ apiKey: process.env.WORLDS_API_KEY });

const slack: SlackSpec = {
  team: { name: "Acme", domain: "acme" },
  users: [
    { name: "alice", real_name: "Alice Tester", email: "alice@acme.test" },
    { name: "bob", real_name: "Bob Tester", email: "bob@acme.test" },
  ],
  channels: [
    {
      name: "general",
      members: ["alice", "bob"],
      messages: [{ user: "alice", text: "Deploy failed on main" }],
    },
  ],
  apps: [
    {
      manifest: {
        display_information: { name: "My app" },
        oauth_config: { scopes: { bot: ["app_mentions:read", "chat:write"] } },
        settings: {
          event_subscriptions: {
            request_url: "https://example.com/slack/events",
            bot_events: ["app_mention"],
          },
        },
      },
      install: { installer: "alice", channels: ["general"] },
    },
  ],
};

const { data: world, error } = await worlds.POST("/api/worlds", {
  body: { name: "Thread routing eval", services: { slack } },
});
if (error) {
  throw new Error(error.error.message);
}

world.services.slack?.api_url;
world.services.slack?.spec.apps[0]?.install?.bot_token;

await worlds.POST("/api/worlds/{worldId}/archive", { params: { path: { worldId: world.id } } });
```

`createClient` returns an [openapi-fetch](https://openapi-ts.dev/openapi-fetch/) client. Create an API key in Settings on makeworlds.dev. Options: `apiKey`, `baseUrl` (defaults to `https://makeworlds.dev`) and any openapi-fetch client option, such as `fetch` or `headers`.

## World controls

The `/_worlds/*` routes act inside a world, on its own hosts: post as a Slack user, share files, create and change Jira issues. Point a client at the world's host:

A world has only the services it was created with, under `services`.

```ts
const { slack: slackService, jira: jiraService } = world.services;
if (!slackService || !jiraService) {
  throw new Error("This world needs Slack and Jira.");
}

const slack = createClient({ apiKey: process.env.WORLDS_API_KEY, baseUrl: slackService.ui_url });
const general = slackService.spec.channels[0].id;
await slack.POST("/_worlds/slack/act", {
  body: { user: "alice", method: "chat.postMessage", args: { channel: general, text: "hi" } },
});

const jira = createClient({ apiKey: process.env.WORLDS_API_KEY, baseUrl: jiraService.site_url });
await jira.POST("/_worlds/jira/issues", {
  body: { user: "alice", project: "ACME", summary: "Checkout fails", status: "To Do" },
});
```

## Types

Every [type](https://makeworlds.dev/docs/types) in the API is exported under the same name, such as `WorldCreate` (the `POST /api/worlds` body), `SlackSpec`, `SlackTeamSpec`, `JiraSpec`, `World` and `ApiError`. `paths` and `components` are exported for anything else.

The OpenAPI document is included as `makeworlds/openapi.json`.

## Develop

The types are generated from the API's routes, so they match it exactly:

```bash
pnpm --filter makeworlds generate
```

CI fails when `openapi.json` or `src/openapi.ts` is out of date.

## Release

Bump `version` in `package.json` in the commit that changes the API, and push to `main`. After CI deploys, `.github/workflows/publish-npm.yml` publishes any version that isn't on npm yet (npm trusted publishing, no token), tags it `makeworlds@<version>` and creates a GitHub release listing the commits since the last one. When the API changes without a bump, the run shows a warning. Don't publish from a laptop.

## License

[Apache 2.0](LICENSE)
