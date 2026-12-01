import { WORLD_NAME_MAX } from "@worlds/db";
import { SERVICES, starterSpecs } from "@worlds/services";
import type { World } from "makeworlds";

import { requireTeam } from "../account.server";
import { actionData, api, formText, orThrow } from "../api.server";
import { DataTable } from "../components/DataTable";
import { Field, FormDialog } from "../components/FormDialog";
import { dateFormat } from "../components/forms";
import { AliasTag, serviceTitles } from "../components/refs";
import { useTeamPath } from "../teams";
import type { Route } from "./+types/worlds";

export const meta = () => [{ title: "Worlds · Worlds" }, { name: "robots", content: "noindex" }];

export async function loader({ request, context, params: { teamId } }: Route.LoaderArgs) {
  requireTeam(context, request, teamId);
  const { worlds } = orThrow(await api(context, request).GET("/api/worlds"));
  return { worlds: worlds.filter((world) => world.team_id === teamId) };
}

export async function action({ request, context, params: { teamId } }: Route.ActionArgs) {
  requireTeam(context, request, teamId);
  const form = await request.formData();
  const intent = formText(form, "intent");
  if (intent === "create-world") {
    const result = await api(context, request).POST("/api/worlds", {
      params: { header: { "x-team-id": teamId } },
      body: {
        name: formText(form, "name"),
        services: starterSpecs(SERVICES.map((service) => service.name)),
      },
    });
    return actionData(intent, result, (world) => ({ createdWorld: world.id }));
  }
  throw new Response("Unknown action.", { status: 400 });
}

export default function Worlds({ loaderData: { worlds }, actionData }: Route.ComponentProps) {
  return (
    <article>
      <header className="section hero">
        <h1>Worlds</h1>
        <p className="lede">
          Each world is a private copy of the services your app talks to, built from a spec. Archive
          it when you're done and its URLs stop working.
        </p>
      </header>
      <section className="section">
        <div className="section-bar">
          <p>
            Create worlds with your own users, channels and apps through the{" "}
            <a href="/docs#create">API</a>.
          </p>
          <FormDialog
            key={actionData?.createdWorld}
            intent="create-world"
            title="New world"
            trigger="New world"
            triggerVariant="primary"
            submitLabel="Create world"
            result={actionData}
          >
            <Field
              label="Name"
              htmlFor="world-name"
              hint="The world gets every service, each with its starter spec."
            >
              <input
                className="input"
                id="world-name"
                name="name"
                maxLength={WORLD_NAME_MAX}
                required
                autoComplete="off"
              />
            </Field>
          </FormDialog>
        </div>
        {worlds.length ? <WorldTable worlds={worlds} /> : <p className="empty">No worlds yet.</p>}
      </section>
    </article>
  );
}

function WorldTable({ worlds }: { worlds: World[] }) {
  const path = useTeamPath();
  return (
    <DataTable columns={["Id", "Name", "Aliases", "Services", "Created"]} actions={false}>
      {worlds.map((world) => (
        <tr key={world.id}>
          <td>
            <a className="world-id" href={path(`/worlds/${world.id}`)}>
              {world.id}
            </a>
          </td>
          <td className="wrap">{world.name}</td>
          <td>
            <span className="tags">
              {world.aliases.map((alias) => (
                <AliasTag key={alias} name={alias} />
              ))}
            </span>
          </td>
          <td>{serviceTitles(world)}</td>
          <td>{dateFormat.format(new Date(world.created_at))}</td>
        </tr>
      ))}
    </DataTable>
  );
}
