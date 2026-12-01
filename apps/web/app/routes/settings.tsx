import { API_KEY_NAME_MAX, TEAM_NAME_MAX } from "@worlds/db";
import type { ApiKey, Member } from "makeworlds";

import { requireAccount } from "../account.server";
import { actionData, api, formText, orThrow } from "../api.server";
import { CopyButton } from "../components/CopyButton";
import { DataTable } from "../components/DataTable";
import { Field, FormDialog } from "../components/FormDialog";
import { type ActionResult, dateFormat } from "../components/forms";
import { Notice } from "../components/Notice";
import type { Route } from "./+types/settings";

export const meta = () => [{ title: "Settings · Worlds" }, { name: "robots", content: "noindex" }];

export async function loader({ request, context }: Route.LoaderArgs) {
  const account = requireAccount(context, request);
  const teamId = account.team.id;
  const client = api(context, request);
  const params = { path: { teamId } };
  const [keysResult, teamResult] = await Promise.all([
    client.GET("/api/teams/{teamId}/api-keys", { params }),
    client.GET("/api/teams/{teamId}", { params }),
  ]);
  const { api_keys: keys } = orThrow(keysResult);
  const { members } = orThrow(teamResult);
  return {
    team: { id: account.team.id, name: account.team.name },
    role: account.role,
    keys,
    members,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const account = requireAccount(context, request);
  const form = await request.formData();
  const intent = formText(form, "intent");
  const client = api(context, request);
  const teamId = account.team.id;
  if (intent === "rename-team") {
    const result = await client.PATCH("/api/teams/{teamId}", {
      params: { path: { teamId } },
      body: { name: formText(form, "name") },
    });
    return actionData(intent, result);
  }
  if (intent === "create-key") {
    const result = await client.POST("/api/teams/{teamId}/api-keys", {
      params: { path: { teamId } },
      body: { name: formText(form, "name") },
    });
    return actionData(intent, result, (key) => ({ secret: key.secret }));
  }
  if (intent === "revoke-key") {
    const keyId = formText(form, "keyId");
    return actionData(
      intent,
      await client.DELETE("/api/teams/{teamId}/api-keys/{keyId}", {
        params: { path: { teamId, keyId } },
      }),
    );
  }
  throw new Response("Unknown action.", { status: 400 });
}

export default function Settings({
  loaderData: { team, role, keys, members },
  actionData,
}: Route.ComponentProps) {
  return (
    <article>
      <header className="section hero">
        <h1>Settings</h1>
        <p className="lede">
          Settings for the team <strong>{team.name}</strong>.
        </p>
      </header>

      <section className="section" id="team">
        <div className="section-bar">
          <div>
            <h2>Team name</h2>
            <p>
              <strong>{team.name}</strong>
              {role !== "owner" && ". Only owners can rename the team."}
            </p>
          </div>
          {role === "owner" && (
            <FormDialog
              key={team.name}
              intent="rename-team"
              title="Rename team"
              trigger="Rename"
              submitLabel="Save"
              result={actionData}
            >
              <Field label="Name" htmlFor="team-name">
                <input
                  className="input"
                  id="team-name"
                  name="name"
                  required
                  maxLength={TEAM_NAME_MAX}
                  defaultValue={team.name}
                  autoComplete="off"
                />
              </Field>
            </FormDialog>
          )}
        </div>
      </section>

      <section className="section" id="keys">
        <div className="section-bar">
          <div>
            <h2>API keys</h2>
            <p>
              Keys belong to your team. Send a key as <code>Authorization: Bearer &lt;key&gt;</code>
              . Keys are shown once and stored only as a hash.
            </p>
          </div>
          <FormDialog
            key={actionData?.secret}
            intent="create-key"
            title="New API key"
            trigger="New key"
            triggerVariant="primary"
            submitLabel="Create key"
            result={actionData}
          >
            <Field label="Name" htmlFor="key-name" hint="Where the key is used, like CI.">
              <input
                className="input"
                id="key-name"
                name="name"
                required
                maxLength={API_KEY_NAME_MAX}
                placeholder="CI"
                autoComplete="off"
              />
            </Field>
          </FormDialog>
        </div>
        {actionData?.secret && (
          <Notice>
            <p>
              <strong>Copy your new key now.</strong> You won't see it again.
            </p>
            <div className="secret">
              <pre>
                <code>{actionData.secret}</code>
              </pre>
              <CopyButton text={actionData.secret} />
            </div>
          </Notice>
        )}
        {keys.length ? (
          <KeyTable keys={keys} result={actionData} />
        ) : (
          <p className="empty">No API keys yet.</p>
        )}
      </section>

      <section className="section" id="members">
        <h2>Members</h2>
        <MemberTable members={members} />
      </section>
    </article>
  );
}

function KeyTable({ keys, result }: { keys: ApiKey[]; result?: ActionResult }) {
  return (
    <DataTable columns={["Name", "Key", "Created", "Last used"]}>
      {keys.map((key) => (
        <tr key={key.id}>
          <td>{key.name}</td>
          <td>
            <code>{key.prefix}…</code>
          </td>
          <td>{dateFormat.format(new Date(key.created_at))}</td>
          <td>{key.last_used_at ? dateFormat.format(new Date(key.last_used_at)) : "Never"}</td>
          <td>
            <FormDialog
              intent="revoke-key"
              title={`Revoke ${key.name}?`}
              trigger="Revoke"
              triggerStyle="text"
              submitLabel="Revoke key"
              submitVariant="danger"
              result={result}
            >
              <input type="hidden" name="keyId" value={key.id} />
              <p>
                Requests with <code>{key.prefix}…</code> fail from now on. This can't be undone.
              </p>
            </FormDialog>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}

function MemberTable({ members }: { members: Member[] }) {
  return (
    <DataTable columns={["Name", "Email", "Role"]} actions={false}>
      {members.map((member) => (
        <tr key={member.id}>
          <td>{member.name ?? "—"}</td>
          <td>{member.email}</td>
          <td>{member.role === "owner" ? "Owner" : "Member"}</td>
        </tr>
      ))}
    </DataTable>
  );
}
