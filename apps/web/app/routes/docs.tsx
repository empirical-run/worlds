import { CodeBlock } from "../components/CodeBlock";
import { type RailHandle } from "../components/Rail";
import { highlight } from "../highlight.server";
import type { Route } from "./+types/docs";

export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, max-age=10",
  Vary: "Cookie",
});

export const meta = () => [{ title: "Get started · Worlds" }];

export const handle: RailHandle = {
  railIndex: () => [
    {
      links: [
        { id: "create", label: "Create a world" },
        { id: "base-url", label: "Point your app at it" },
        { id: "drive", label: "Drive the world" },
        { id: "aliases", label: "Keep URLs fixed" },
      ],
    },
  ],
};

const createExample = `curl -X POST https://makeworlds.dev/api/worlds \\
  -H "Authorization: Bearer $WORLDS_API_KEY" \\
  -H "content-type: application/json" \\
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
  }'`;

const webClientExample = `const client = new WebClient(token, {
  slackApiUrl: world.services.slack.api_url,
});`;

const driveExample = `import { createClient } from "makeworlds";

const slack = createClient({
  apiKey: process.env.WORLDS_API_KEY,
  baseUrl: world.services.slack.ui_url,
});
const bot = world.services.slack.spec.apps[0].install.bot_user_id;

await slack.POST("/_worlds/slack/act", {
  body: {
    user: "alice",
    method: "chat.postMessage",
    args: { channel: "general", text: \`<@\${bot}> hello\` },
  },
});`;

const aliasExample = `curl -X POST https://makeworlds.dev/api/aliases \\
  -H "Authorization: Bearer $WORLDS_API_KEY" \\
  -H "content-type: application/json" \\
  -d '{ "name": "staging", "world_id": "world_k2v9x0q1m4" }'

curl -X PATCH https://makeworlds.dev/api/aliases/staging \\
  -H "Authorization: Bearer $WORLDS_API_KEY" \\
  -H "content-type: application/json" \\
  -d '{ "world_id": "world_p7c3n8w2j5" }'`;

export async function loader() {
  const [create, webClient, install, drive, alias] = await Promise.all([
    highlight(createExample, "curl"),
    highlight(webClientExample, "ts"),
    highlight("npm install makeworlds", "bash"),
    highlight(driveExample, "ts"),
    highlight(aliasExample, "curl"),
  ]);
  return { examples: { create, webClient, install, drive, alias } };
}

export default function Docs({ loaderData }: Route.ComponentProps) {
  return <DocsContent examples={loaderData.examples} />;
}

export function DocsContent({ examples }: Awaited<ReturnType<typeof loader>>) {
  return (
    <article>
      <header className="section hero">
        <h1>Get started</h1>
        <p className="lede">Create a world, point your app at it, and drive it from your tests.</p>
      </header>

      <section className="section" id="create">
        <h2>Create a world</h2>
        <p>
          Create an API key in <a href="/settings">Settings</a>, then create a world. This one has a
          Slack workspace with your app installed in <code>#general</code>.
        </p>
        <CodeBlock lines={examples.create} />
        <p>
          A world has only the services you give a spec for. Ids, tokens and credentials you leave
          out are generated; pin them to match what your app already stores. The response has each
          service&apos;s URLs and its spec with the generated values filled in. A world never
          changes its spec: to change it, create a new world.
        </p>
      </section>

      <section className="section" id="base-url">
        <h2>Point your app at it</h2>
        <p>
          Use the world&apos;s URLs in place of the real service&apos;s. With{" "}
          <code>@slack/web-api</code>:
        </p>
        <CodeBlock lines={examples.webClient} />
        <p>
          Each service&apos;s page under Services lists which URL replaces which host, and what the
          world supports: <a href="/docs/slack">Slack</a>, <a href="/docs/jira">Jira</a>,{" "}
          <a href="/docs/linear">Linear</a> and <a href="/docs/google-picker">Google Drive</a>.
        </p>
      </section>

      <section className="section" id="drive">
        <h2>Drive the world</h2>
        <p>
          Tests act in a world the way its users would. <code>makeworlds</code> is a typed client
          for the <a href="/docs/api">API</a>, with every request and response in{" "}
          <a href="/docs/types">Types</a>.
        </p>
        <CodeBlock lines={examples.install} />
        <p>
          Point it at a service&apos;s host to use that world&apos;s control routes. Posting as
          alice sends your app the <code>app_mention</code> event:
        </p>
        <CodeBlock lines={examples.drive} />
        <p>
          Archive a world with <code>POST /api/worlds/:id/archive</code> when you&apos;re done.
        </p>
      </section>

      <section className="section" id="aliases">
        <h2>Keep URLs fixed</h2>
        <p>
          A world&apos;s URLs change with every world. Point an alias at it instead:{" "}
          <code>staging</code> serves the world as <code>staging-slack.makeworlds.dev</code>, and
          moving the alias moves those URLs to another world. Tokens and installs stay with the old
          world, so pin your app&apos;s credentials in the spec.
        </p>
        <CodeBlock lines={examples.alias} />
      </section>
    </article>
  );
}
