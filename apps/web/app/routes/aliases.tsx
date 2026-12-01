import type { AliasChange, AliasDetail } from "makeworlds";

import { requireTeam } from "../account.server";
import { actionData, api, formText, orThrow } from "../api.server";
import { actorLabel, timeFormat, type WorldCards } from "../components/AliasChange";
import { DataTable } from "../components/DataTable";
import { Field, FormDialog } from "../components/FormDialog";
import { AliasTag, worldCard, WorldRef, WorldSelect } from "../components/refs";
import { useTeamPath } from "../teams";
import type { Route } from "./+types/aliases";

export const meta = () => [{ title: "Aliases · Worlds" }, { name: "robots", content: "noindex" }];

export async function loader({ request, context, params: { teamId } }: Route.LoaderArgs) {
  requireTeam(context, request, teamId);
  const client = api(context, request, teamId);
  const [{ aliases }, { worlds }] = await Promise.all([
    client.GET("/api/aliases").then(orThrow),
    client.GET("/api/worlds").then(orThrow),
  ]);
  const details = await Promise.all(
    aliases
      .filter((alias) => alias.team_id === teamId)
      .map((alias) =>
        client.GET("/api/aliases/{name}", { params: { path: { name: alias.name } } }).then(orThrow),
      ),
  );
  return {
    aliases: details,
    worlds: worlds.filter((world) => world.team_id === teamId).map(worldCard),
  };
}

export async function action({ request, context, params: { teamId } }: Route.ActionArgs) {
  requireTeam(context, request, teamId);
  const form = await request.formData();
  const intent = formText(form, "intent");
  if (intent === "create-alias") {
    return actionData(
      intent,
      await api(context, request, teamId).POST("/api/aliases", {
        body: { name: formText(form, "name"), world_id: formText(form, "worldId") },
      }),
      (alias) => ({ createdAlias: alias.name }),
    );
  }
  throw new Response("Unknown action.", { status: 400 });
}

export default function Aliases({
  loaderData: { aliases, worlds },
  actionData,
}: Route.ComponentProps) {
  const worldCards: WorldCards = new Map(worlds.map((world) => [world.id, world]));
  const path = useTeamPath();
  return (
    <article>
      <header className="section hero">
        <h1>Aliases</h1>
        <p className="lede">
          An alias is a fixed name for a world's hosts. <code>staging-slack.makeworlds.dev</code>{" "}
          serves whichever world <code>staging</code> points at, so move the alias to a new world
          and your app's URLs stay the same.
        </p>
      </header>
      <section className="section">
        <div className="section-bar">
          <p>
            {aliases.length
              ? "Open an alias to move it, delete it or see its history."
              : "Point an alias at a world to give it fixed URLs."}
          </p>
          {worlds.length > 0 && (
            <FormDialog
              key={actionData?.createdAlias}
              intent="create-alias"
              title="New alias"
              trigger="New alias"
              triggerVariant="primary"
              submitLabel="Create alias"
              result={actionData}
            >
              <Field
                label="Name"
                htmlFor="alias-name"
                hint="2 to 30 lowercase letters and digits, starting with a letter, and not 10 characters long. Names are unique across all teams."
              >
                <input
                  className="input"
                  id="alias-name"
                  name="name"
                  required
                  maxLength={30}
                  pattern="[a-z][a-z0-9]{1,29}"
                  placeholder="staging"
                  autoComplete="off"
                />
              </Field>
              <Field label="World" htmlFor="alias-world">
                <WorldSelect id="alias-world" worlds={worlds} />
              </Field>
            </FormDialog>
          )}
        </div>
        {!worlds.length && !aliases.length ? (
          <p className="empty">
            Create a <a href={path("/worlds")}>world</a> first, then point an alias at it.
          </p>
        ) : aliases.length ? (
          <AliasTable aliases={aliases} worlds={worldCards} />
        ) : (
          <p className="empty">No aliases yet.</p>
        )}
      </section>
    </article>
  );
}

function AliasTable({ aliases, worlds }: { aliases: AliasDetail[]; worlds: WorldCards }) {
  return (
    <DataTable columns={["Alias", "World", "Last change", "By", "When"]} actions={false}>
      {aliases.map((alias) => {
        const [latest] = alias.changes;
        return (
          <tr key={alias.name}>
            <td>
              <AliasTag name={alias.name} />
            </td>
            <td>
              <WorldRef id={alias.world_id} world={worlds.get(alias.world_id)} />
            </td>
            <td>{latest && <LatestChange change={latest} worlds={worlds} />}</td>
            <td className="wrap">{latest && actorLabel(latest.changed_by)}</td>
            <td>{latest && timeFormat.format(new Date(latest.created_at))}</td>
          </tr>
        );
      })}
    </DataTable>
  );
}

function LatestChange({ change, worlds }: { change: AliasChange; worlds: WorldCards }) {
  const from = change.from_world_id;
  return from ? (
    <>
      Moved from <WorldRef id={from} world={worlds.get(from)} />
    </>
  ) : (
    <>Created</>
  );
}
