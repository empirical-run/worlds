import { ButtonLink } from "../components/Button";
import { CodeBlock, CodeTokens, type CodeLine } from "../components/CodeBlock";
import { GitHubMark } from "../components/ProviderMarks";
import { type RailHandle } from "../components/Rail";
import { GoogleDriveMark, JiraMark, LinearMark, SlackMark } from "../components/ServiceMarks";
import { highlight } from "../highlight.server";
import type { Route } from "./+types/home";

export const meta = () => [{ title: "Worlds" }];

export const handle: RailHandle = {
  numberedRailIndex: true,
  railIndex: () => [
    {
      links: [
        { id: "how", label: "How it works" },
        { id: "open-source", label: "Open source" },
        { id: "services", label: "Services" },
      ],
    },
  ],
};

const REPO_URL = "https://github.com/empirical-run/worlds";

const SERVICES = [
  { name: "Slack", Mark: SlackMark, href: "/docs/slack", detail: "Workspaces, apps, events" },
  { name: "Jira", Mark: JiraMark, href: "/docs/jira", detail: "Cloud sites, 3LO, webhooks" },
  {
    name: "Linear",
    Mark: LinearMark,
    href: "/docs/linear",
    detail: "OAuth apps, GraphQL, webhooks",
  },
  {
    name: "Google Drive",
    Mark: GoogleDriveMark,
    href: "/docs/google-picker",
    detail: "My Drive and the Picker",
  },
];

const createExample = `const { data: world } = await worlds.POST("/api/worlds", {
  body: { name: "Mention test", services: { slack: spec } },
});`;

const pointExample = `const client = new WebClient(token, {
  slackApiUrl: world.services.slack.api_url,
});`;

const driveExample = `await slack.POST("/_worlds/slack/act", {
  body: {
    user: "alice",
    method: "chat.postMessage",
    args: { channel: "general", text: \`<@\${bot}> hello\` },
  },
});`;

const specExample = `{
  team: { name: "Acme", domain: "acme" },
  users: [{ name: "alice", real_name: "Alice", email: "alice@acme.test" }],
  channels: [{ name: "general", members: ["alice"] }],
  apps: [{ manifest, install: { installer: "alice" } }],
}`;

const worldExample = `{
  id: "world_k2v9x0q1m4",
  name: "Mention test",
  services: {
    slack: {
      api_url: "https://k2v9x0q1m4-slack.makeworlds.dev/api/",
      ui_url: "https://k2v9x0q1m4-slack.makeworlds.dev/",
      spec,
    },
  },
}`;

const clientExample = `const slack = createClient({
  apiKey: process.env.WORLDS_API_KEY,
  baseUrl: world.services.slack.ui_url,
});`;

export async function loader() {
  const [create, point, drive, spec, world, apiUrl, client, bot] = await Promise.all([
    highlight(createExample, "ts"),
    highlight(pointExample, "ts"),
    highlight(driveExample, "ts"),
    highlight(specExample, "ts"),
    highlight(worldExample, "ts"),
    highlight(`"https://k2v9x0q1m4-slack.makeworlds.dev/api/"`, "ts"),
    highlight(clientExample, "ts"),
    highlight("world.services.slack.spec.apps[0].install.bot_user_id", "ts"),
  ]);
  return { examples: { create, point, drive }, hintCode: { spec, world, apiUrl, client, bot } };
}

function HintCode({ lines }: { lines: CodeLine[] }) {
  return (
    <code className="hover-card-code">
      <CodeTokens lines={lines} />
    </code>
  );
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { examples, hintCode } = loaderData;
  return (
    <>
      <section className="section hero">
        <h1>Staging for the services you don&apos;t own.</h1>
        <p className="lede">
          Hosted, stateful worlds of third-party apps, with real APIs, OAuth and webhooks. Test your
          app and agents end to end.
        </p>
        <div className="actions">
          <ButtonLink variant="primary" href="/settings">
            Get an API key
          </ButtonLink>
          <ButtonLink href={REPO_URL}>
            <GitHubMark />
            View on GitHub
          </ButtonLink>
        </div>
      </section>

      <section className="section" id="how">
        <h2>
          <span className="section-num">01</span>
          How it works
        </h2>
        <h3>Create a world</h3>
        <p>
          A spec sets the scene: users, channels, messages, and your app already installed. Keep it
          in your repo next to the code that depends on it.
        </p>
        <CodeBlock
          lines={examples.create}
          hints={{
            spec: {
              title: "spec: SlackSpec",
              body: (
                <>
                  What the world starts with. Ids and tokens you leave out are generated.
                  <HintCode lines={hintCode.spec} />
                </>
              ),
            },
            world: {
              title: "world: World",
              body: (
                <>
                  The new world, with each service&apos;s URLs and its spec with generated values
                  filled in.
                  <HintCode lines={hintCode.world} />
                </>
              ),
            },
          }}
        />
        <h3>Point your app at it</h3>
        <p>Your SDK stays. Only its base URL changes.</p>
        <CodeBlock
          lines={examples.point}
          hints={{
            api_url: {
              title: "api_url",
              body: (
                <>
                  This world&apos;s Slack Web API. Every world answers on its own host.
                  <HintCode lines={hintCode.apiUrl} />
                </>
              ),
            },
          }}
        />
        <h3>Drive it from your tests</h3>
        <p>
          Act as any user with <a href="/docs/client">makeworlds</a>. Your app gets the signed{" "}
          <code>app_mention</code> event, and replies the way it would on Slack.
        </p>
        <CodeBlock
          lines={examples.drive}
          hints={{
            slack: {
              title: "slack: makeworlds client",
              body: (
                <>
                  A typed client for the world&apos;s Slack controls.
                  <HintCode lines={hintCode.client} />
                </>
              ),
            },
            '"/_worlds/slack/act"': {
              title: "Act as a user",
              body: "Calls a Slack Web API method as a user in the world. Your app gets the events as if they did it.",
            },
            '"alice"': {
              title: "user",
              body: "A user from the spec, by name or id.",
            },
            bot: {
              title: "bot",
              body: (
                <>
                  Your app&apos;s bot user id, generated or pinned in the spec.
                  <HintCode lines={hintCode.bot} />
                </>
              ),
            },
          }}
        />
      </section>

      <section className="section" id="open-source">
        <h2>
          <span className="section-num">02</span>
          Open source
        </h2>
        <p>
          Worlds is Apache 2.0. Read how each service behaves, fork it, or run every service on your
          own machine.
        </p>
        <ul>
          <li>
            <strong>Built on Cloudflare.</strong> Each world is a Durable Object that holds the
            state of every service in it, with its own hosts.
          </li>
          <li>
            <strong>Add the service you need.</strong> A service is one package: a contract of
            OpenAPI schemas and the runtime that hosts it.
          </li>
          <li>
            <strong>Slack builds on emulate.</strong> The Slack world comes from{" "}
            <a href="https://github.com/vercel-labs/emulate">vercel-labs/emulate</a>; Jira, Linear
            and Google Drive are written here.
          </li>
        </ul>
        <div className="actions">
          <ButtonLink href={REPO_URL}>
            <GitHubMark />
            Star on GitHub
          </ButtonLink>
        </div>
      </section>

      <section className="section" id="services">
        <h2>
          <span className="section-num">03</span>
          Services
        </h2>
        <div className="services">
          {SERVICES.map((service) => (
            <a className="service" key={service.name} href={service.href}>
              <service.Mark />
              <span className="service-text">
                {service.name}
                <span>{service.detail}</span>
              </span>
            </a>
          ))}
        </div>
        <p className="fine">
          Need another one? <a href={`${REPO_URL}/issues`}>Open an issue</a>.
        </p>
      </section>
    </>
  );
}
