# makeworlds

A typed client for the [Worlds](https://makeworlds.dev) API: hosted, stateful worlds of the services your app depends on (Slack first), for testing apps and agents end to end.

```bash
npm install makeworlds
```

```ts
import { createClient, type SlackSpec, type UserSpec } from "makeworlds";

const worlds = createClient({ apiKey: process.env.WORLDS_API_KEY });

const users: UserSpec[] = [
  { name: "alice", full_name: "Alice Tester", email: "alice@acme.test" },
  { name: "bob", full_name: "Bob Tester", email: "bob@acme.test" },
];

const slack: SlackSpec = {
  team: { name: "Acme", domain: "acme" },
  users,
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

Every service takes the same `UserSpec` (`name`, `full_name`, `email`), so one `users` list can seed Slack, Jira, Linear and Google; give each service the people it should have. Service-only fields, such as a pinned Slack `token`, are added on top.

`createClient` returns an [openapi-fetch](https://openapi-ts.dev/openapi-fetch/) client. Create an API key in Settings on makeworlds.dev. Options: `apiKey`, `baseUrl` (defaults to `https://makeworlds.dev`) and any openapi-fetch client option, such as `fetch` or `headers`.

## World controls

The `/_worlds/*` routes act inside a world, on its own hosts: post as a Slack user, share files, create and change Jira issues. `worlds.world(world)` gives a client for each of the world's services, with the same API key and options, typed to that service's routes:

```ts
const { slack, jira } = worlds.world(world);

await slack.POST("/_worlds/slack/act", {
  body: { user: "alice", method: "chat.postMessage", args: { channel: "general", text: "hi" } },
});

await jira.POST("/_worlds/jira/issues", {
  body: { user: "alice", project: "ACME", summary: "Checkout fails", status: "To Do" },
});
```

A world has only the services it was created with. Using a service it doesn't have throws. Each service's controls are at its `control_url`.

## Types

Every [type](https://makeworlds.dev/docs/types) in the API is exported under the same name, such as `WorldCreate` (the `POST /api/worlds` body), `SlackSpec`, `SlackTeamSpec`, `JiraSpec`, `World` and `ApiError`. `paths` and `components` are exported for anything else.

The OpenAPI document is included as `makeworlds/openapi.json`.

## License

[Apache 2.0](LICENSE)
