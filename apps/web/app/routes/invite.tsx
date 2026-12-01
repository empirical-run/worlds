import { Form, redirect } from "react-router";

import { requireAccount } from "../account.server";
import { actionData, api } from "../api.server";
import { Button, ButtonLink } from "../components/Button";
import { dateFormat, FormError, useSubmitting } from "../components/forms";
import { teamPath } from "../teams";
import type { Route } from "./+types/invite";

export const meta = () => [{ title: "Invite · Worlds" }, { name: "robots", content: "noindex" }];

export async function loader({ request, context, params: { token } }: Route.LoaderArgs) {
  requireAccount(context, request);
  const result = await api(context, request).GET("/api/invites/{token}", {
    params: { path: { token } },
  });
  if (result.response.status === 404) {
    return { invite: null };
  }
  if (result.error) {
    throw new Response(result.error.error.message, { status: result.response.status });
  }
  if (result.data.member) {
    throw redirect(teamPath(result.data.team.id, "/worlds"));
  }
  return { invite: result.data };
}

export async function action({ request, context, params: { token } }: Route.ActionArgs) {
  requireAccount(context, request);
  const result = await api(context, request).POST("/api/invites/{token}/accept", {
    params: { path: { token } },
  });
  return result.error
    ? actionData("accept-invite", result)
    : redirect(teamPath(result.data.id, "/worlds"));
}

export default function InvitePage({ loaderData: { invite }, actionData }: Route.ComponentProps) {
  const submitting = useSubmitting("accept-invite");
  if (!invite) {
    return (
      <article>
        <header className="section hero">
          <h1>This invite link doesn't work</h1>
          <p className="lede">It expired or was revoked. Ask a team owner for a new link.</p>
          <div className="actions">
            <ButtonLink href="/worlds">Your worlds</ButtonLink>
          </div>
        </header>
      </article>
    );
  }
  return (
    <article>
      <header className="section hero">
        <h1>Join {invite.team.name}</h1>
        <p className="lede">
          You're invited to <strong>{invite.team.name}</strong> on Worlds. You'll join as a member
          and see its worlds, aliases and API keys. The link works until{" "}
          {dateFormat.format(new Date(invite.expires_at))}.
        </p>
        <Form method="post" className="actions">
          <input type="hidden" name="intent" value="accept-invite" />
          <Button variant="primary" type="submit" disabled={submitting}>
            Join {invite.team.name}
          </Button>
        </Form>
        {actionData?.error && !submitting && <FormError error={actionData.error} />}
      </header>
    </article>
  );
}
