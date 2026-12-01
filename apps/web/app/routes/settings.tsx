import { API_KEY_NAME_MAX, TEAM_NAME_MAX } from "@worlds/db";
import type { ApiKey, Invite, Member } from "makeworlds";
import { redirect } from "react-router";

import { requireAccount, requireTeam } from "../account.server";
import { actionData, api, formText, orThrow } from "../api.server";
import { CopyButton } from "../components/CopyButton";
import { DataTable } from "../components/DataTable";
import { Field, FormDialog } from "../components/FormDialog";
import { type ActionResult, dateFormat } from "../components/forms";
import { Notice } from "../components/Notice";
import type { Route } from "./+types/settings";

export const meta = () => [{ title: "Settings · Worlds" }, { name: "robots", content: "noindex" }];

export async function loader({ request, context, params: { teamId } }: Route.LoaderArgs) {
  const { team, role } = requireTeam(context, request, teamId);
  const { user } = requireAccount(context, request);
  const client = api(context, request, teamId);
  const [keysResult, teamResult, invitesResult] = await Promise.all([
    client.GET("/api/team/api-keys"),
    client.GET("/api/team"),
    role === "owner" ? client.GET("/api/team/invites") : null,
  ]);
  const { api_keys: keys } = orThrow(keysResult);
  const { members } = orThrow(teamResult);
  return {
    team: { id: team.id, name: team.name },
    role,
    me: user.id,
    keys,
    members,
    invites: invitesResult ? orThrow(invitesResult).invites : null,
  };
}

export async function action({ request, context, params: { teamId } }: Route.ActionArgs) {
  requireTeam(context, request, teamId);
  const form = await request.formData();
  const intent = formText(form, "intent");
  const client = api(context, request, teamId);
  if (intent === "rename-team") {
    const result = await client.PATCH("/api/team", {
      body: { name: formText(form, "name") },
    });
    return actionData(intent, result);
  }
  if (intent === "create-key") {
    const result = await client.POST("/api/team/api-keys", {
      body: { name: formText(form, "name") },
    });
    return actionData(intent, result, (key) => ({ secret: key.secret }));
  }
  if (intent === "revoke-key") {
    const keyId = formText(form, "keyId");
    return actionData(
      intent,
      await client.DELETE("/api/team/api-keys/{keyId}", {
        params: { path: { keyId } },
      }),
    );
  }
  if (intent === "remove-member") {
    const userId = formText(form, "userId");
    const result = await client.DELETE("/api/team/members/{userId}", {
      params: { path: { userId } },
    });
    const left = userId === requireAccount(context, request).user.id;
    return result.error || !left ? actionData(intent, result) : redirect("/worlds");
  }
  if (intent === "create-invite") {
    return actionData(intent, await client.POST("/api/team/invites"), (invite) => ({
      inviteUrl: invite.url,
    }));
  }
  if (intent === "revoke-invite") {
    const inviteId = formText(form, "inviteId");
    return actionData(
      intent,
      await client.DELETE("/api/team/invites/{inviteId}", { params: { path: { inviteId } } }),
    );
  }
  throw new Response("Unknown action.", { status: 400 });
}

export default function Settings({
  loaderData: { team, role, me, keys, members, invites },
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
        <div className="section-bar">
          <div>
            <h2>Members</h2>
            <p>
              {role === "owner"
                ? "Invite people with a link. Anyone signed in who opens it in the next 7 days joins as a member. A team always keeps an owner."
                : "Owners can invite people with a link."}
            </p>
          </div>
          {role === "owner" && (
            <FormDialog
              key={actionData?.inviteUrl}
              intent="create-invite"
              title="New invite link"
              trigger="Invite"
              triggerVariant="primary"
              submitLabel="Create link"
              result={actionData}
            >
              <p>
                Anyone signed in who opens the link in the next 7 days joins{" "}
                <strong>{team.name}</strong> as a member. The link is shown once.
              </p>
            </FormDialog>
          )}
        </div>
        {actionData?.inviteUrl && (
          <Notice>
            <p>
              <strong>Copy the invite link now.</strong> You won't see it again.
            </p>
            <div className="secret">
              <pre>
                <code>{actionData.inviteUrl}</code>
              </pre>
              <CopyButton text={actionData.inviteUrl} />
            </div>
          </Notice>
        )}
        <MemberTable
          members={members}
          me={me}
          owner={role === "owner"}
          team={team.name}
          result={actionData}
        />
        {invites && invites.length > 0 && (
          <>
            <h3>Open invite links</h3>
            <InviteTable invites={invites} members={members} result={actionData} />
          </>
        )}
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

function MemberTable({
  members,
  me,
  owner,
  team,
  result,
}: {
  members: Member[];
  me: string;
  owner: boolean;
  team: string;
  result?: ActionResult;
}) {
  const owners = members.filter((member) => member.role === "owner").length;
  return (
    <DataTable columns={["Name", "Email", "Role"]}>
      {members.map((member) => (
        <tr key={member.id}>
          <td>{member.name ?? "—"}</td>
          <td>{member.email}</td>
          <td>{member.role === "owner" ? "Owner" : "Member"}</td>
          <td>
            <MemberAction
              member={member}
              self={member.id === me}
              owner={owner}
              lastOwner={member.role === "owner" && owners === 1}
              team={team}
              result={result}
            />
          </td>
        </tr>
      ))}
    </DataTable>
  );
}

function MemberAction({
  member,
  self,
  owner,
  lastOwner,
  team,
  result,
}: {
  member: Member;
  self: boolean;
  owner: boolean;
  lastOwner: boolean;
  team: string;
  result?: ActionResult;
}) {
  if (lastOwner || (!self && !owner)) {
    return null;
  }
  const name = member.name ?? member.email;
  return (
    <FormDialog
      intent="remove-member"
      title={self ? `Leave ${team}?` : `Remove ${name}?`}
      trigger={self ? "Leave" : "Remove"}
      triggerStyle="text"
      submitLabel={self ? "Leave team" : "Remove member"}
      submitVariant="danger"
      result={result}
    >
      <input type="hidden" name="userId" value={member.id} />
      <p>
        {self
          ? `You lose access to ${team}'s worlds, aliases and API keys. An invite link brings you back.`
          : `${name} loses access to ${team}'s worlds, aliases and API keys. Worlds and keys they created stay.`}
      </p>
    </FormDialog>
  );
}

function InviteTable({
  invites,
  members,
  result,
}: {
  invites: Invite[];
  members: Member[];
  result?: ActionResult;
}) {
  const names = new Map(members.map((member) => [member.id, member.name ?? member.email]));
  return (
    <DataTable columns={["Created by", "Created", "Expires"]}>
      {invites.map((invite) => (
        <tr key={invite.id}>
          <td>{(invite.created_by && names.get(invite.created_by)) ?? "—"}</td>
          <td>{dateFormat.format(new Date(invite.created_at))}</td>
          <td>{dateFormat.format(new Date(invite.expires_at))}</td>
          <td>
            <FormDialog
              intent="revoke-invite"
              title="Revoke this invite link?"
              trigger="Revoke"
              triggerStyle="text"
              submitLabel="Revoke link"
              submitVariant="danger"
              result={result}
            >
              <input type="hidden" name="inviteId" value={invite.id} />
              <p>The link stops working. People who already joined stay in the team.</p>
            </FormDialog>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
