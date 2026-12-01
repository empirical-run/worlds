import { ButtonLink } from "../components/Button";
import { CodeBlock } from "../components/CodeBlock";
import { GitHubMark } from "../components/ProviderMarks";
import { type RailHandle } from "../components/Rail";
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
  { name: "Slack", href: "/docs/slack", detail: "Workspaces, apps, events" },
  { name: "Jira", href: "/docs/jira", detail: "Cloud sites, 3LO, webhooks" },
  { name: "Linear", href: "/docs/linear", detail: "OAuth apps, GraphQL, webhooks" },
  { name: "Google Drive", href: "/docs/google-picker", detail: "My Drive and the Picker" },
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

export async function loader() {
  const [create, point, drive] = await Promise.all([
    highlight(createExample, "ts"),
    highlight(pointExample, "ts"),
    highlight(driveExample, "ts"),
  ]);
  return { examples: { create, point, drive } };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { examples } = loaderData;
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
        <span className="section-num">01</span>
        <h2>How it works</h2>
        <h3>Create a world</h3>
        <p>
          A spec sets the scene: users, channels, messages, and your app already installed. Keep it
          in your repo next to the code that depends on it.
        </p>
        <CodeBlock lines={examples.create} />
        <h3>Point your app at it</h3>
        <p>Your SDK stays. Only its base URL changes.</p>
        <CodeBlock lines={examples.point} />
        <h3>Drive it from your tests</h3>
        <p>
          Act as any user with <a href="/docs/client">makeworlds</a>. Your app gets the signed{" "}
          <code>app_mention</code> event, and replies the way it would on Slack.
        </p>
        <CodeBlock lines={examples.drive} />
      </section>

      <section className="section" id="open-source">
        <span className="section-num">02</span>
        <h2>Open source</h2>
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
          <ButtonLink href={`${REPO_URL}/blob/main/CONTRIBUTING.md`}>Add a service</ButtonLink>
        </div>
      </section>

      <section className="section" id="services">
        <span className="section-num">03</span>
        <h2>Services</h2>
        <div className="services">
          {SERVICES.map((service) => (
            <a className="service" key={service.name} href={service.href}>
              {service.name}
              <span>{service.detail}</span>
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
