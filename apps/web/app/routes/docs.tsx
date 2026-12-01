import { CodeBlock } from "../components/CodeBlock";
import { type RailHandle } from "../components/Rail";
import { highlight } from "../highlight.server";
import type { Route } from "./+types/docs";

export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, max-age=10",
  Vary: "Cookie",
});

export const meta = () => [{ title: "Docs · Worlds" }];

export const handle: RailHandle = {
  railIndex: () => [
    {
      links: [
        { id: "create", label: "Create a world" },
        { id: "base-url", label: "Point your app at a world" },
        { id: "aliases", label: "Aliases" },
        { id: "install", label: "Install your app" },
        { id: "events", label: "Receive events" },
        { id: "jira", label: "Jira" },
        { id: "linear", label: "Linear" },
        { id: "google", label: "Google Drive" },
        { id: "worlds-api", label: "Worlds API" },
        { id: "control", label: "World controls" },
      ],
    },
  ],
};

const aliasExample = `curl -X POST https://makeworlds.dev/api/aliases \\
  -H "Authorization: Bearer $WORLDS_API_KEY" \\
  -H "content-type: application/json" \\
  -d '{ "name": "staging", "world_id": "world_k2v9x0q1m4" }'

curl -X PATCH https://makeworlds.dev/api/aliases/staging \\
  -H "Authorization: Bearer $WORLDS_API_KEY" \\
  -H "content-type: application/json" \\
  -d '{ "world_id": "world_p7c3n8w2j5" }'`;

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

const curlExample = `curl https://makeworlds.dev/api/team \\
  -H "Authorization: Bearer $WORLDS_API_KEY"`;

const clientExample = `import { createClient, type SlackSpec } from "makeworlds";

const worlds = createClient({ apiKey: process.env.WORLDS_API_KEY });

const slack: SlackSpec = {
  team: { name: "Acme", domain: "acme" },
  users: [
    { name: "alice", real_name: "Alice Tester", email: "alice@acme.test" },
    { name: "bob", real_name: "Bob Tester", email: "bob@acme.test" },
  ],
  channels: [{ name: "general", members: ["alice", "bob"] }],
};

const { data: world, error } = await worlds.POST("/api/worlds", {
  body: { name: "My first world", services: { slack } },
});`;

const controlExample = `if (!world.services.jira) {
  throw new Error("This world has no Jira.");
}

const jira = createClient({
  apiKey: process.env.WORLDS_API_KEY,
  baseUrl: world.services.jira.site_url,
});

await jira.POST("/_worlds/jira/issues", {
  body: {
    user: "alice",
    project: "ACME",
    summary: "Checkout fails",
    status: "To Do",
    labels: ["triage"],
  },
});`;

export async function loader() {
  const [create, webClient, alias, curl, install, client, control] = await Promise.all([
    highlight(createExample, "curl"),
    highlight(webClientExample, "ts"),
    highlight(aliasExample, "curl"),
    highlight(curlExample, "bash"),
    highlight("npm install makeworlds", "bash"),
    highlight(clientExample, "ts"),
    highlight(controlExample, "ts"),
  ]);
  return { examples: { create, webClient, alias, curl, install, client, control } };
}

export default function Docs({ loaderData }: Route.ComponentProps) {
  return <DocsContent examples={loaderData.examples} />;
}

export function DocsContent({ examples }: Awaited<ReturnType<typeof loader>>) {
  return (
    <article>
      <header className="section hero">
        <h1>Getting started</h1>
        <p className="lede">
          Create a world, point your Slack app at it, and drive it from the UI or the API.
        </p>
      </header>

      <section className="section" id="create">
        <h2>Create a world</h2>
        <p>
          Create an API key in <a href="/settings">Settings</a>, then create a world (or create one
          on the <a href="/worlds">Worlds</a> page). Each world is separate from every other, and
          stays up until you archive it.
        </p>
        <CodeBlock lines={examples.create} />
        <p>
          A world has the services you give a spec for under <code>services</code>, and at least
          one. The <code>slack</code> spec describes everything in the workspace: the team (its name
          and domain are required), users, channels with their members and messages, and apps
          defined by standard Slack app manifests. Ids, credentials and tokens you leave out are
          generated; pin them (a team id, a user token, an app's client secret or a bot token) to
          match what your app already stores. Nothing else is filled in for you: a world without a{" "}
          <code>slack</code> spec has no Slack, and no <code>services.slack</code>.
        </p>
        <p>
          The response has the world's Slack under <code>services.slack</code>: its URLs (
          <code>api_url</code>, <code>oauth_authorize_url</code>, <code>ui_url</code>) and{" "}
          <code>spec</code>: the spec with everything generated filled in, also at{" "}
          <code>GET /api/worlds/:id/spec</code>. A world never changes its spec; to change it,
          create a new world. Worlds are cheap.
        </p>
      </section>

      <section className="section" id="base-url">
        <h2>Point your app at a world</h2>
        <p>
          Use the world's <code>services.slack.api_url</code> as your Slack base URL. With{" "}
          <code>@slack/web-api</code>:
        </p>
        <CodeBlock lines={examples.webClient} />
      </section>

      <section className="section" id="aliases">
        <h2>Aliases</h2>
        <p>
          A world's URLs change with every new world. To keep your app's configuration fixed, point
          an alias at the world: <code>staging</code> serves the world's hosts as{" "}
          <code>staging-slack.makeworlds.dev</code>, <code>staging-jira-api.makeworlds.dev</code>{" "}
          and so on. Move the alias and the same URLs serve the new world from the next request.
        </p>
        <CodeBlock lines={examples.alias} />
        <p>
          While an alias points at a world, the world uses the alias's hosts in everything it
          returns and sends, such as Jira's <code>issue.self</code> and webhook payloads. State does
          not move with the alias: OAuth installs and tokens stay in the old world, so pin your
          app's credentials in the spec and install it again after a move. Alias names are unique
          across all teams. A world can't be archived while an alias points at it. Manage aliases
          and see their history on the <a href="/aliases">Aliases</a> page.
        </p>
      </section>

      <section className="section" id="install">
        <h2>Install your app</h2>
        <p>
          Apps with an <code>install</code> (naming the <code>installer</code>) are installed
          already. Otherwise send users to the world's{" "}
          <code>services.slack.oauth_authorize_url</code> instead of slack.com. Redirect URIs match
          the manifest's <code>redirect_urls</code> the way Slack matches them (same scheme, host
          and port; the path equal or below). Worlds also accepts a <code>*</code> in the host, such
          as <code>https://*-preview.example.com/oauth/callback</code>, for preview deployments.{" "}
          <code>oauth.v2.access</code> exchanges the code for a bot token as usual.
        </p>
        <p>
          <code>apps.manifest.export</code> and <code>validate</code> work as on Slack.{" "}
          <code>create</code>, <code>update</code> and <code>delete</code> answer{" "}
          <code>restricted_action</code>: a world's apps come from its spec.
        </p>
      </section>

      <section className="section" id="events">
        <h2>Receive events</h2>
        <p>
          The world posts the events your manifest subscribes to (
          <code>settings.event_subscriptions.bot_events</code>) to its <code>request_url</code>,
          signed with the app's signing secret, for every app installed in the world. A non-2xx
          response, a connection failure or no answer within 3 seconds is retried with{" "}
          <code>X-Slack-Retry-Num</code> right away, after 1 minute and after 5 minutes.
        </p>
      </section>

      <section className="section" id="jira">
        <h2>Jira</h2>
        <p>
          A world with a <code>jira</code> spec has a Jira Cloud site. The spec names the site and
          describes its users, projects, issues (each with a <code>reporter</code>) and OAuth 2.0
          (3LO) apps (name, <code>callback_urls</code>, <code>scopes</code>, optional pinned{" "}
          <code>credentials</code>). Like Atlassian, the site answers on three hosts, returned as{" "}
          <code>jira.auth_url</code> (in place of auth.atlassian.com), <code>jira.api_url</code>{" "}
          (api.atlassian.com) and <code>jira.site_url</code> (your-site.atlassian.net). Point your
          app's two Atlassian base URLs at the first two; it learns the site URL and cloud id from{" "}
          <code>/oauth/token/accessible-resources</code>, as it would in production.
        </p>
        <p>
          Supported: <code>/authorize</code> (a consent page where you pick the user),{" "}
          <code>/oauth/token</code> with rotating refresh tokens, and under{" "}
          <code>/ex/jira/{"{cloudId}"}/rest/api/3</code>: <code>GET issue</code>,{" "}
          <code>POST issue/{"{key}"}/comment</code>, <code>GET user</code>, <code>GET myself</code>{" "}
          and dynamic webhooks (<code>GET/POST/DELETE webhook</code>,{" "}
          <code>PUT webhook/refresh</code>). Webhook JQL supports <code>labels</code>,{" "}
          <code>project</code>, <code>status</code>, <code>issuekey</code>, <code>assignee</code>{" "}
          and <code>reporter</code> with <code>=</code>, <code>!=</code>, <code>in</code> and{" "}
          <code>not in</code>, joined by <code>AND</code>. Deliveries are signed with a JWT (HS256,
          the app's client secret) and retried up to 5 times, 5 to 15 minutes apart, on 408, 409,
          425, 429, 5xx or no answer within 10 seconds.
        </p>
      </section>

      <section className="section" id="linear">
        <h2>Linear</h2>
        <p>
          A world with a <code>linear</code> spec has a Linear workspace. The spec names the
          workspace and describes its users, teams, issues and OAuth applications (name,{" "}
          <code>callback_urls</code>, <code>scopes</code>, an optional <code>webhook_url</code> and
          optional pinned <code>credentials</code>). Like Linear, it answers on two hosts, returned
          as <code>linear.app_url</code> (in place of linear.app) and <code>linear.api_url</code>{" "}
          (api.linear.app).
        </p>
        <p>
          Supported: <code>/oauth/authorize</code> (a consent page where you pick who authorizes;{" "}
          <code>actor=app</code> installs an app user), <code>/oauth/token</code> with Linear's
          24-hour access tokens and rotating 30-day refresh tokens, <code>/oauth/revoke</code>, and
          a subset of <code>/graphql</code>: <code>viewer</code>, <code>organization</code>,{" "}
          <code>teams</code>, <code>issue</code>, <code>commentCreate</code>,{" "}
          <code>reactionCreate</code> and <code>attachmentCreate</code>. Assigning an issue to the
          app sends an <code>AppUserNotification</code> webhook (<code>issueAssignedToYou</code>) to
          its <code>webhook_url</code>, signed in <code>Linear-Signature</code> with the webhook
          secret and retried after 1 minute, 1 hour and 6 hours unless the app answers 200.
        </p>
      </section>

      <section className="section" id="google">
        <h2>Google Drive</h2>
        <p>
          A world with a <code>google</code> spec has Google accounts, each with a My Drive. The
          spec lists the users, OAuth web clients (<code>redirect_uris</code>, an optional{" "}
          <code>project_number</code> and pinned <code>credentials</code> with the API key), files
          and folders with an owner and optional <code>shared_with</code>, and drive.file{" "}
          <code>grants</code>. It answers on two hosts, returned as <code>google.accounts_url</code>{" "}
          (in place of accounts.google.com, apis.google.com and drive.google.com) and{" "}
          <code>google.api_url</code> (oauth2.googleapis.com and www.googleapis.com).
        </p>
        <p>
          Supported: the <code>drive.file</code> scope and the Google Picker. Load{" "}
          <code>/js/api.js</code> from the accounts URL and build the Picker as usual; with{" "}
          <code>setAppId</code> set to the app&apos;s project number, picks grant the app those
          files. Drive v3 then sees only granted files (and files the app created), with
          Google&apos;s <code>notFound</code>, <code>appNotAuthorizedToFile</code> and{" "}
          <code>fileNotDownloadable</code> errors for the rest. Grants outlive token refresh and
          revocation.
        </p>
        <p>
          <a href="/docs/google-picker">Google Picker</a> walks through it end to end: the world
          spec, loading the Picker, callback data, what the app can see, CSP and tests without a
          browser.
        </p>
      </section>

      <section className="section" id="worlds-api">
        <h2>Worlds API</h2>
        <p>
          Create an API key in <a href="/settings">Settings</a> and send it as{" "}
          <code>Authorization: Bearer &lt;key&gt;</code>. A key belongs to one team, and every
          request with it acts in that team.
        </p>
        <CodeBlock lines={examples.curl} />
        <p>
          Every endpoint is in the <a href="/docs/api">API reference</a>, generated from{" "}
          <a href="/api/openapi.json">
            <code>/api/openapi.json</code>
          </a>
          .
        </p>
        <p>
          From TypeScript, the <code>makeworlds</code> package is a typed client for the same API
          (built on <code>openapi-fetch</code>), with types for every request and response, named as
          on the <a href="/docs/types">Types</a> page (<code>WorldCreate</code>,{" "}
          <code>SlackSpec</code>, <code>SlackState</code>).
        </p>
        <CodeBlock lines={examples.install} />
        <CodeBlock lines={examples.client} />
      </section>

      <section className="section" id="control">
        <h2>World controls</h2>
        <p>
          Routes on a world's own hosts drive it from outside, the way its users would: get a user's
          Slack token, call Slack methods as a user (an @mention of your app sends the event), share
          files, and create, change, comment on and delete Jira issues, which sends the webhooks
          Jira would.
        </p>
        <p>
          They take your team's API key as <code>Authorization: Bearer &lt;key&gt;</code>, or your
          makeworlds.dev session. <code>user</code> names who acts, by name or id. Errors have the
          same shape as the Worlds API. Every route is in the <a href="/docs/api">API reference</a>,
          under Slack world and Jira world, and in the <code>makeworlds</code> types: point a client
          at the world's host.
        </p>
        <CodeBlock lines={examples.control} />
        <p>
          Archive a world with <code>POST /api/worlds/:id/archive</code>. Archiving takes it offline
          for good.
        </p>
      </section>
    </article>
  );
}
