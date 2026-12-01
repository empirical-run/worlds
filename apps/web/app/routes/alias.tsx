import { Fragment } from "react";
import { redirect } from "react-router";

import { requireTeam } from "../account.server";
import { actionData, api, formText, orThrow } from "../api.server";
import { actorLabel, ChangeSummary, timeFormat, type WorldCards } from "../components/AliasChange";
import { DataTable } from "../components/DataTable";
import { Field, FormDialog } from "../components/FormDialog";
import { worldCard, WorldRef, WorldSelect } from "../components/refs";
import { ServiceUrls } from "../components/ServiceUrls";
import { teamPath, useTeamPath } from "../teams";
import type { Route } from "./+types/alias";

export const meta = ({ params }: Route.MetaArgs) => [
  { title: `${params.name} · Aliases · Worlds` },
  { name: "robots", content: "noindex" },
];

export async function loader({ request, context, params: { teamId, name } }: Route.LoaderArgs) {
  requireTeam(context, request, teamId);
  const client = api(context, request, teamId);
  const [alias, { worlds }] = await Promise.all([
    client.GET("/api/aliases/{name}", { params: { path: { name } } }).then(orThrow),
    client.GET("/api/worlds").then(orThrow),
  ]);
  if (alias.team_id !== teamId) {
    throw new Response("No alias with that name is visible to you.", { status: 404 });
  }
  return {
    alias,
    worlds: worlds.filter((world) => world.team_id === teamId).map(worldCard),
  };
}

export async function action({ request, context, params: { teamId, name } }: Route.ActionArgs) {
  requireTeam(context, request, teamId);
  const form = await request.formData();
  const intent = formText(form, "intent");
  const client = api(context, request, teamId);
  const path = { params: { path: { name } } };
  if (intent === "move-alias") {
    return actionData(
      intent,
      await client.PATCH("/api/aliases/{name}", {
        ...path,
        body: { world_id: formText(form, "worldId") },
      }),
    );
  }
  if (intent === "delete-alias") {
    const result = await client.DELETE("/api/aliases/{name}", path);
    return result.error ? actionData(intent, result) : redirect(teamPath(teamId, "/aliases"));
  }
  throw new Response("Unknown action.", { status: 400 });
}

export default function AliasPage({
  loaderData: { alias, worlds },
  actionData,
}: Route.ComponentProps) {
  const worldCards: WorldCards = new Map(worlds.map((world) => [world.id, world]));
  const others = worlds.filter((world) => world.id !== alias.world_id);
  const services = Object.values(alias.services);
  const path = useTeamPath();
  return (
    <article>
      <header className="section hero">
        <p className="eyebrow">
          <a href={path("/aliases")}>Aliases</a>
        </p>
        <h1 className="world-title">{alias.name}</h1>
        <p className="lede">
          Points at <WorldRef id={alias.world_id} world={worldCards.get(alias.world_id)} />
          {services.length > 0 && (
            <>
              , so <code>{alias.name}-*.makeworlds.dev</code> serves its{" "}
              {services.map((service) => service.title).join(", ")}.
            </>
          )}
        </p>
        <div className="actions">
          {others.length > 0 && (
            <FormDialog
              key={alias.world_id}
              intent="move-alias"
              title={`Move ${alias.name}`}
              trigger="Move"
              triggerVariant="primary"
              submitLabel="Move alias"
              result={actionData}
            >
              <Field
                label="To world"
                htmlFor="move-world"
                hint="The alias's hosts serve the new world from the next request. Installs and tokens stay in the old world."
              >
                <WorldSelect id="move-world" worlds={others} />
              </Field>
            </FormDialog>
          )}
          <FormDialog
            intent="delete-alias"
            title={`Delete ${alias.name}?`}
            trigger="Delete"
            submitLabel="Delete alias"
            submitVariant="danger"
            result={actionData}
          >
            <p>Its hosts stop working right away and the name is free for any team to take.</p>
          </FormDialog>
        </div>
      </header>

      <section className="section">
        <h2>URLs</h2>
        <p>The world's URLs on the alias's hosts. Point your app at these.</p>
        {services.map((service) => (
          <Fragment key={service.title}>
            <h3>{service.title}</h3>
            <ServiceUrls service={service} />
          </Fragment>
        ))}
      </section>

      <section className="section">
        <h2>History</h2>
        <p>Every time the alias was created, moved or deleted, newest first.</p>
        <DataTable columns={["Change", "By", "When"]} actions={false}>
          {alias.changes.map((change) => (
            <tr key={change.id}>
              <td>
                <ChangeSummary change={change} worlds={worldCards} />
              </td>
              <td>{actorLabel(change.changed_by)}</td>
              <td>{timeFormat.format(new Date(change.created_at))}</td>
            </tr>
          ))}
        </DataTable>
      </section>
    </article>
  );
}
