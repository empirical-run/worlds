import type { AliasChange, AliasDetail, World } from "makeworlds";
import { Form } from "react-router";

import { requireAccount } from "../account.server";
import { actionData, api, formText, orThrow } from "../api.server";
import { TextButton } from "../components/Button";
import { DataTable } from "../components/DataTable";
import {
  ActionError,
  dateFormat,
  InlineTextForm,
  RowAction,
  useSubmitting,
} from "../components/forms";
import type { Route } from "./+types/aliases";

export const meta = () => [{ title: "Aliases · Worlds" }, { name: "robots", content: "noindex" }];

export async function loader({ request, context }: Route.LoaderArgs) {
  const account = requireAccount(context, request);
  const client = api(context, request);
  const [{ aliases }, { worlds }] = await Promise.all([
    client.GET("/api/aliases").then(orThrow),
    client.GET("/api/worlds").then(orThrow),
  ]);
  const details = await Promise.all(
    aliases
      .filter((alias) => alias.team_id === account.team.id)
      .map((alias) =>
        client.GET("/api/aliases/{name}", { params: { path: { name: alias.name } } }).then(orThrow),
      ),
  );
  return {
    aliases: details,
    worlds: worlds
      .filter((world) => world.team_id === account.team.id)
      .map(({ id, name }) => ({ id, name })),
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  requireAccount(context, request);
  const form = await request.formData();
  const intent = formText(form, "intent");
  const client = api(context, request);
  if (intent === "create-alias") {
    return actionData(
      intent,
      await client.POST("/api/aliases", {
        body: { name: formText(form, "name"), world_id: formText(form, "worldId") },
      }),
      (alias) => ({ createdAlias: alias.name }),
    );
  }
  if (intent === "move-alias") {
    return actionData(
      intent,
      await client.PATCH("/api/aliases/{name}", {
        params: { path: { name: formText(form, "name") } },
        body: { world_id: formText(form, "worldId") },
      }),
    );
  }
  if (intent === "delete-alias") {
    return actionData(
      intent,
      await client.DELETE("/api/aliases/{name}", {
        params: { path: { name: formText(form, "name") } },
      }),
    );
  }
  throw new Response("Unknown action.", { status: 400 });
}

type WorldOption = Pick<World, "id" | "name">;

export default function Aliases({
  loaderData: { aliases, worlds },
  actionData,
}: Route.ComponentProps) {
  const worldNames = new Map(worlds.map((world) => [world.id, world.name]));
  return (
    <article>
      <header className="section hero">
        <h1>Aliases</h1>
        <p className="lede">
          An alias is a fixed name for a world's hosts. <code>preview-slack.makeworlds.dev</code>{" "}
          serves whichever world <code>preview</code> points at, so move the alias to a new world
          and your app's URLs stay the same.
        </p>
      </header>
      <section className="section">
        {worlds.length ? (
          <InlineTextForm
            key={actionData?.createdAlias}
            intent="create-alias"
            label="Name"
            input={{
              id: "alias-name",
              name: "name",
              required: true,
              maxLength: 30,
              pattern: "[a-z][a-z0-9]{1,29}",
              placeholder: "preview",
              title: "2 to 30 lowercase letters and digits, starting with a letter",
            }}
            submitLabel="Create alias"
            variant="primary"
            result={actionData}
          >
            <label htmlFor="alias-world">World</label>
            <WorldSelect id="alias-world" worlds={worlds} />
          </InlineTextForm>
        ) : (
          <p className="empty">
            Create a <a href="/worlds">world</a> first, then point an alias at it.
          </p>
        )}
        <ActionError result={actionData} intent="move-alias" />
        <ActionError result={actionData} intent="delete-alias" />
        {aliases.length ? (
          <AliasTable aliases={aliases} worlds={worlds} worldNames={worldNames} />
        ) : (
          <p className="empty">No aliases yet.</p>
        )}
      </section>
      {aliases.length > 0 && (
        <section className="section">
          <h2>History</h2>
          <p>When each alias was created and moved, and by whom, newest first.</p>
          <HistoryTable aliases={aliases} worldNames={worldNames} />
        </section>
      )}
    </article>
  );
}

function AliasTable({
  aliases,
  worlds,
  worldNames,
}: {
  aliases: AliasDetail[];
  worlds: WorldOption[];
  worldNames: Map<string, string>;
}) {
  return (
    <DataTable columns={["Name", "World", "Services", "Since"]}>
      {aliases.map((alias) => (
        <tr key={alias.name}>
          <td>
            <code>{alias.name}</code>
          </td>
          <td>
            <WorldName id={alias.world_id} worldNames={worldNames} />
          </td>
          <td>
            <ul className="world-services">
              {Object.entries(alias.services).map(([name, service]) => (
                <li key={name}>
                  <a href={service.ui_url}>{service.title}</a>
                </li>
              ))}
            </ul>
          </td>
          <td>{dateFormat.format(new Date(alias.updated_at))}</td>
          <td>
            <div className="row-actions">
              <MoveForm alias={alias} worlds={worlds} />
              <RowAction intent="delete-alias" name="name" value={alias.name}>
                Delete
              </RowAction>
            </div>
          </td>
        </tr>
      ))}
    </DataTable>
  );
}

function MoveForm({ alias, worlds }: { alias: AliasDetail; worlds: WorldOption[] }) {
  const submitting = useSubmitting("move-alias", { name: "name", value: alias.name });
  const others = worlds.filter((world) => world.id !== alias.world_id);
  if (!others.length) {
    return null;
  }
  return (
    <Form className="move-form" method="post">
      <input type="hidden" name="intent" value="move-alias" />
      <input type="hidden" name="name" value={alias.name} />
      <label className="visually-hidden" htmlFor={`move-${alias.name}`}>
        Move {alias.name} to
      </label>
      <WorldSelect id={`move-${alias.name}`} worlds={others} />
      <TextButton type="submit" disabled={submitting}>
        Move
      </TextButton>
    </Form>
  );
}

function WorldSelect({ id, worlds }: { id: string; worlds: WorldOption[] }) {
  return (
    <select className="input select" id={id} name="worldId" required>
      {worlds.map((world) => (
        <option key={world.id} value={world.id} title={world.id}>
          {world.name}
        </option>
      ))}
    </select>
  );
}

function HistoryTable({
  aliases,
  worldNames,
}: {
  aliases: AliasDetail[];
  worldNames: Map<string, string>;
}) {
  const changes = aliases
    .flatMap((alias) => alias.changes.map((change) => ({ alias: alias.name, change })))
    .sort((a, b) => b.change.created_at.localeCompare(a.change.created_at));
  return (
    <DataTable columns={["Alias", "Change", "By", "When"]}>
      {changes.map(({ alias, change }) => (
        <tr key={change.id}>
          <td>
            <code>{alias}</code>
          </td>
          <td>
            <ChangeSummary change={change} worldNames={worldNames} />
          </td>
          <td>{change.changed_by ? actorLabel(change.changed_by) : "Removed"}</td>
          <td>{timeFormat.format(new Date(change.created_at))}</td>
          <td />
        </tr>
      ))}
    </DataTable>
  );
}

function ChangeSummary({
  change,
  worldNames,
}: {
  change: AliasChange;
  worldNames: Map<string, string>;
}) {
  const { from_world_id: from, to_world_id: to } = change;
  if (from && to) {
    return (
      <>
        <WorldName id={from} worldNames={worldNames} /> →{" "}
        <WorldName id={to} worldNames={worldNames} />
      </>
    );
  }
  if (to) {
    return (
      <>
        Created on <WorldName id={to} worldNames={worldNames} />
      </>
    );
  }
  return from ? (
    <>
      Deleted from <WorldName id={from} worldNames={worldNames} />
    </>
  ) : null;
}

function WorldName({ id, worldNames }: { id: string; worldNames: Map<string, string> }) {
  const name = worldNames.get(id);
  return name ? <span title={id}>{name}</span> : <code title="Archived">{id}</code>;
}

function actorLabel(actor: NonNullable<AliasChange["changed_by"]>): string {
  return actor.type === "api_key" ? `${actor.name} (API key)` : actor.name;
}

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});
