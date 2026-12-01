import { loadApiSpec } from "../api-spec.server";
import { type RailHandle } from "../components/Rail";
import { SERVICE_REFERENCE_LINKS, ServiceReference } from "../components/ServiceReference";
import type { OpenApiDocument } from "../openapi";
import type { Route } from "./+types/jira";

export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, max-age=10",
  Vary: "Cookie",
});

export const meta = () => [{ title: "Jira · Worlds" }];

export async function loader({ request, context }: Route.LoaderArgs) {
  return { spec: await loadApiSpec(context, request) };
}

export const handle: RailHandle = {
  railIndex: () => [
    {
      links: [
        { id: "oauth", label: "Sign in and call Jira" },
        { id: "webhooks", label: "Webhooks" },
        ...SERVICE_REFERENCE_LINKS,
      ],
    },
  ],
};

export default function Jira({ loaderData }: Route.ComponentProps) {
  return <JiraContent spec={loaderData.spec} />;
}

export function JiraContent({ spec }: { spec: OpenApiDocument }) {
  return (
    <article>
      <header className="section hero">
        <h1>Jira</h1>
        <p className="lede">
          A world with a <code>jira</code> spec has a Jira Cloud site: its users, projects, issues
          and OAuth 2.0 (3LO) apps.
        </p>
      </header>

      <section className="section" id="oauth">
        <h2>Sign in and call Jira</h2>
        <p>
          Point your app&apos;s two Atlassian base URLs at <code>auth_url</code> and{" "}
          <code>api_url</code>. It learns the site URL and cloud id from{" "}
          <code>/oauth/token/accessible-resources</code>, as in production. The consent page lets
          you pick which user signs in, and refresh tokens rotate.
        </p>
        <p>
          Under <code>/ex/jira/{"{cloudId}"}/rest/api/3</code>: <code>GET issue</code>,{" "}
          <code>POST issue/{"{key}"}/comment</code>, <code>GET user</code> and{" "}
          <code>GET myself</code>.
        </p>
      </section>

      <section className="section" id="webhooks">
        <h2>Webhooks</h2>
        <p>
          Dynamic webhooks (<code>GET</code>/<code>POST</code>/<code>DELETE webhook</code>,{" "}
          <code>PUT webhook/refresh</code>). JQL supports <code>labels</code>, <code>project</code>,{" "}
          <code>status</code>, <code>issuekey</code>, <code>assignee</code> and{" "}
          <code>reporter</code> with <code>=</code>, <code>!=</code>, <code>in</code> and{" "}
          <code>not in</code>, joined by <code>AND</code>. Deliveries carry a JWT signed with the
          app&apos;s client secret and are retried like Jira&apos;s.
        </p>
      </section>

      <ServiceReference spec={spec} service="jira" urls="JiraUrls" tag="Jira world" />
    </article>
  );
}
