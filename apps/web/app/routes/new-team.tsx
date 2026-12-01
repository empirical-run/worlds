import { TEAM_NAME_MAX } from "@worlds/db";
import { Form, redirect } from "react-router";

import { requireAccount } from "../account.server";
import { actionData, api, formText } from "../api.server";
import { Button } from "../components/Button";
import { Field } from "../components/FormDialog";
import { FormError, useSubmitting } from "../components/forms";
import { teamPath } from "../teams";
import type { Route } from "./+types/new-team";

export const meta = () => [{ title: "New team · Worlds" }, { name: "robots", content: "noindex" }];

export function loader({ request, context }: Route.LoaderArgs) {
  requireAccount(context, request);
  return null;
}

export async function action({ request, context }: Route.ActionArgs) {
  requireAccount(context, request);
  const form = await request.formData();
  const result = await api(context, request).POST("/api/teams", {
    body: { name: formText(form, "name") },
  });
  return result.error
    ? actionData("create-team", result)
    : redirect(teamPath(result.data.id, "/worlds"));
}

export default function NewTeam({ actionData }: Route.ComponentProps) {
  const submitting = useSubmitting("create-team");
  return (
    <article>
      <header className="section hero">
        <h1>New team</h1>
        <p className="lede">A team has its own worlds, aliases and API keys. You are its owner.</p>
      </header>
      <section className="section">
        <Form className="new-team-form" method="post">
          <input type="hidden" name="intent" value="create-team" />
          <Field label="Name" htmlFor="team-name">
            <input
              className="input"
              id="team-name"
              name="name"
              required
              maxLength={TEAM_NAME_MAX}
              autoComplete="off"
              autoFocus
            />
          </Field>
          {actionData?.error && !submitting && <FormError error={actionData.error} />}
          <div>
            <Button variant="primary" type="submit" disabled={submitting}>
              Create team
            </Button>
          </div>
        </Form>
      </section>
    </article>
  );
}
