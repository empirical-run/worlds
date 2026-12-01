import { CodeBlock } from "../components/CodeBlock";
import { type RailHandle } from "../components/Rail";
import { highlight } from "../highlight.server";
import type { Route } from "./+types/client";

export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, max-age=10",
  Vary: "Cookie",
});

export const meta = () => [{ title: "TypeScript client · Worlds" }];

export const handle: RailHandle = {
  railIndex: () => [
    {
      links: [
        { id: "install", label: "Install" },
        { id: "calls", label: "Make calls" },
        { id: "controls", label: "World controls" },
        { id: "types", label: "Types" },
      ],
    },
  ],
};

const setupExample = `import { createClient } from "makeworlds";

const worlds = createClient({ apiKey: process.env.WORLDS_API_KEY });`;

const callExample = `import { type SlackSpec } from "makeworlds";

const slack: SlackSpec = {
  team: { name: "Acme", domain: "acme" },
  users: [{ name: "alice", real_name: "Alice Tester", email: "alice@acme.test" }],
  channels: [{ name: "general", members: ["alice"] }],
};

const { data: world, error } = await worlds.POST("/api/worlds", {
  body: { name: "Thread routing eval", services: { slack } },
});
if (error) {
  throw new Error(\`\${error.error.code}: \${error.error.message}\`);
}`;

const controlExample = `if (!world.services.slack) {
  throw new Error("This world has no Slack.");
}

const control = createClient({
  apiKey: process.env.WORLDS_API_KEY,
  baseUrl: world.services.slack.ui_url,
});

await control.POST("/_worlds/slack/act", {
  body: {
    user: "alice",
    method: "chat.postMessage",
    args: { channel: "general", text: "Deploy failed on main" },
  },
});`;

const typesExample = `import type { World, WorldCreate, SlackSpec, ApiError } from "makeworlds";`;

export async function loader() {
  const [install, setup, call, control, types] = await Promise.all([
    highlight("npm install makeworlds", "bash"),
    highlight(setupExample, "ts"),
    highlight(callExample, "ts"),
    highlight(controlExample, "ts"),
    highlight(typesExample, "ts"),
  ]);
  return { examples: { install, setup, call, control, types } };
}

export default function Client({ loaderData }: Route.ComponentProps) {
  return <ClientContent examples={loaderData.examples} />;
}

export function ClientContent({ examples }: Awaited<ReturnType<typeof loader>>) {
  return (
    <article>
      <header className="section hero">
        <h1>TypeScript client</h1>
        <p className="lede">
          <a href="https://www.npmjs.com/package/makeworlds">
            <code>makeworlds</code>
          </a>{" "}
          is a typed client for the Worlds API, generated from the same routes as the{" "}
          <a href="/docs/api">API reference</a>.
        </p>
      </header>

      <section className="section" id="install">
        <h2>Install</h2>
        <CodeBlock lines={examples.install} />
        <CodeBlock lines={examples.setup} />
        <p>
          <code>createClient</code> returns an{" "}
          <a href="https://openapi-ts.dev/openapi-fetch/">openapi-fetch</a> client. It takes{" "}
          <code>apiKey</code> (create one in <a href="/settings">Settings</a>), <code>baseUrl</code>{" "}
          (<code>https://makeworlds.dev</code> by default) and any openapi-fetch option, such as{" "}
          <code>fetch</code> or <code>headers</code>.
        </p>
      </section>

      <section className="section" id="calls">
        <h2>Make calls</h2>
        <p>
          Paths, bodies and responses are typed. Every call returns <code>data</code> or{" "}
          <code>error</code>, never both, and errors have one shape:{" "}
          <code>{`{ error: { code, message } }`}</code>.
        </p>
        <CodeBlock lines={examples.call} />
      </section>

      <section className="section" id="controls">
        <h2>World controls</h2>
        <p>
          A world&apos;s control routes live on its own hosts. Point a second client at the
          service&apos;s URL; the routes are listed on each service&apos;s page, such as{" "}
          <a href="/docs/slack#controls">Slack</a>.
        </p>
        <CodeBlock lines={examples.control} />
      </section>

      <section className="section" id="types">
        <h2>Types</h2>
        <p>
          Every type on the <a href="/docs/types">Types</a> page is exported under the same name.{" "}
          <code>paths</code> and <code>components</code> cover the rest, and the OpenAPI document is
          in the package as <code>makeworlds/openapi.json</code>.
        </p>
        <CodeBlock lines={examples.types} />
      </section>
    </article>
  );
}
