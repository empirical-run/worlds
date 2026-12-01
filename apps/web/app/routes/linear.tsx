import { loadApiSpec } from "../api-spec.server";
import { type RailHandle } from "../components/Rail";
import { SERVICE_REFERENCE_LINKS, ServiceReference } from "../components/ServiceReference";
import type { OpenApiDocument } from "../openapi";
import type { Route } from "./+types/linear";

export const headers: Route.HeadersFunction = () => ({
  "Cache-Control": "private, max-age=10",
  Vary: "Cookie",
});

export const meta = () => [{ title: "Linear · Worlds" }];

export async function loader({ request, context }: Route.LoaderArgs) {
  return { spec: await loadApiSpec(context, request) };
}

export const handle: RailHandle = {
  railIndex: () => [
    {
      links: [
        { id: "oauth", label: "Sign in and call Linear" },
        { id: "webhooks", label: "Webhooks" },
        ...SERVICE_REFERENCE_LINKS,
      ],
    },
  ],
};

export default function Linear({ loaderData }: Route.ComponentProps) {
  return <LinearContent spec={loaderData.spec} />;
}

export function LinearContent({ spec }: { spec: OpenApiDocument }) {
  return (
    <article>
      <header className="section hero">
        <h1>Linear</h1>
        <p className="lede">
          A world with a <code>linear</code> spec has a Linear workspace: its users, teams, issues
          and OAuth applications.
        </p>
      </header>

      <section className="section" id="oauth">
        <h2>Sign in and call Linear</h2>
        <p>
          OAuth works as on Linear: a consent page where you pick who authorizes (
          <code>actor=app</code> installs an app user), 24-hour access tokens and rotating refresh
          tokens. <code>/graphql</code> supports <code>viewer</code>, <code>organization</code>,{" "}
          <code>teams</code>, <code>issue</code>, <code>commentCreate</code>,{" "}
          <code>reactionCreate</code> and <code>attachmentCreate</code>.
        </p>
      </section>

      <section className="section" id="webhooks">
        <h2>Webhooks</h2>
        <p>
          Assigning an issue to the app user sends an <code>AppUserNotification</code> to the
          app&apos;s <code>webhook_url</code>, and uninstalling sends <code>OAuthApp</code>{" "}
          <code>revoked</code>. Deliveries are signed in <code>Linear-Signature</code> and retried
          like Linear&apos;s.
        </p>
      </section>

      <ServiceReference spec={spec} service="linear" urls="LinearUrls" tag="Linear world" />
    </article>
  );
}
