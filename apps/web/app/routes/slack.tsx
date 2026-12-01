import { loadApiSpec } from "../api-spec.server";
import { type RailHandle } from "../components/Rail";
import { SERVICE_REFERENCE_LINKS, ServiceReference } from "../components/ServiceReference";
import type { OpenApiDocument } from "../openapi";
import type { Route } from "./+types/slack";

export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, max-age=10",
  Vary: "Cookie",
});

export const meta = () => [{ title: "Slack · Worlds" }];

export async function loader({ request, context }: Route.LoaderArgs) {
  return { spec: await loadApiSpec(context, request) };
}

export const handle: RailHandle = {
  railIndex: () => [
    {
      links: [
        { id: "install", label: "Install your app" },
        { id: "events", label: "Receive events" },
        { id: "ui", label: "Slack UI" },
        ...SERVICE_REFERENCE_LINKS,
      ],
    },
  ],
};

export default function Slack({ loaderData }: Route.ComponentProps) {
  return <SlackContent spec={loaderData.spec} />;
}

export function SlackContent({ spec }: { spec: OpenApiDocument }) {
  return (
    <article>
      <header className="section hero">
        <h1>Slack</h1>
        <p className="lede">
          A world with a <code>slack</code> spec has a Slack workspace: its team, users, channels
          with their messages, and apps defined by standard Slack app manifests.
        </p>
      </header>

      <section className="section" id="install">
        <h2>Install your app</h2>
        <p>
          Apps with an <code>install</code> are installed already. Otherwise send users to{" "}
          <code>oauth_authorize_url</code> instead of slack.com, and exchange the code with{" "}
          <code>oauth.v2.access</code> as usual. Redirect URIs match the manifest&apos;s{" "}
          <code>redirect_urls</code> the way Slack matches them, and a <code>*</code> in the host,
          such as <code>https://*-preview.example.com/oauth/callback</code>, matches preview
          deployments.
        </p>
        <p>
          A world&apos;s apps come from its spec, so <code>apps.manifest.create</code>,{" "}
          <code>update</code> and <code>delete</code> answer <code>restricted_action</code>.
        </p>
      </section>

      <section className="section" id="events">
        <h2>Receive events</h2>
        <p>
          Every installed app gets the <code>bot_events</code> its manifest subscribes to at its{" "}
          <code>request_url</code>, signed with its signing secret. A non-2xx answer, a failed
          connection or no answer within 3 seconds is retried right away, after 1 minute and after 5
          minutes, with <code>X-Slack-Retry-Num</code>.
        </p>
      </section>

      <section className="section" id="ui">
        <h2>Slack UI</h2>
        <p>
          <code>ui_url</code> opens the workspace for your team&apos;s members. Pick a user under
          Acting as and post as them: <code>@name</code> is a real mention, so mentioning your app
          sends it <code>app_mention</code>.
        </p>
      </section>

      <ServiceReference spec={spec} service="slack" urls="SlackUrls" tag="Slack world" />
    </article>
  );
}
