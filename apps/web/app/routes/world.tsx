import type {
  GoogleState,
  JiraState,
  LinearState,
  SlackState,
  WorldServices,
  WorldServiceStates,
} from "makeworlds";
import { redirect } from "react-router";

import { requireTeam } from "../account.server";
import { actionData, api, orThrow } from "../api.server";
import { ButtonLink } from "../components/Button";
import { FormDialog } from "../components/FormDialog";
import { dateFormat } from "../components/forms";
import { AliasTag } from "../components/refs";
import { ServiceUrls } from "../components/ServiceUrls";
import { teamPath, useTeamPath } from "../teams";
import type { Route } from "./+types/world";

export const meta = ({ params }: Route.MetaArgs) => [
  { title: `${params.worldId} · Worlds` },
  { name: "robots", content: "noindex" },
];

export async function loader({ request, context, params: { teamId, worldId } }: Route.LoaderArgs) {
  requireTeam(context, request, teamId);
  const client = api(context, request, teamId);
  const path = { params: { path: { worldId } } };
  const [world, spec] = await Promise.all([
    client.GET("/api/worlds/{worldId}", path).then(orThrow),
    client.GET("/api/worlds/{worldId}/spec", path),
  ]);
  if (world.team_id !== teamId) {
    throw new Response("No world with that id is visible to you.", { status: 404 });
  }
  return { world, states: spec.data?.services ?? null };
}

export async function action({ request, context, params: { teamId, worldId } }: Route.ActionArgs) {
  requireTeam(context, request, teamId);
  const result = await api(context, request, teamId).POST("/api/worlds/{worldId}/archive", {
    params: { path: { worldId } },
  });
  return result.error ? actionData("archive-world", result) : redirect(teamPath(teamId, "/worlds"));
}

type ServiceName = keyof WorldServices;

export default function WorldPage({
  loaderData: { world, states },
  actionData,
}: Route.ComponentProps) {
  const services = Object.entries(world.services) as [
    ServiceName,
    NonNullable<WorldServices[ServiceName]>,
  ][];
  const path = useTeamPath();
  return (
    <article>
      <header className="section hero">
        <p className="eyebrow">
          <a href={path("/worlds")}>Worlds</a>
        </p>
        <h1 className="world-title">{world.id}</h1>
        <p className="lede">{world.name}</p>
        <dl className="facts">
          <div className="fact">
            <dt>Created</dt>
            <dd>{dateFormat.format(new Date(world.created_at))}</dd>
          </div>
          <div className="fact">
            <dt>Aliases</dt>
            <dd>
              {world.aliases.length ? (
                <span className="tags">
                  {world.aliases.map((alias) => (
                    <AliasTag key={alias} name={alias} />
                  ))}
                </span>
              ) : (
                <>
                  None. <a href={path("/aliases")}>Point an alias</a> at it.
                </>
              )}
            </dd>
          </div>
        </dl>
      </header>

      {services.map(([name, service]) => (
        <section className="section" key={name} id={name}>
          <div className="section-bar">
            <h2>{service.title}</h2>
            <ButtonLink href={service.ui_url}>Open {service.title}</ButtonLink>
          </div>
          <ServiceState name={name} states={states} />
          <h3>URLs</h3>
          <ServiceUrls service={service} />
          {states?.[name] && (
            <details className="spec">
              <summary>Spec</summary>
              <p>
                What the world was created from, with generated ids, credentials and tokens filled
                in. Also at <code>GET /api/worlds/{world.id}/spec</code>.
              </p>
              <pre>
                <code>{JSON.stringify(states[name], null, 2)}</code>
              </pre>
            </details>
          )}
        </section>
      ))}

      <section className="section">
        <h2>Archive</h2>
        <p>
          Archiving takes the world offline for good: its URLs stop working and pending event
          deliveries are dropped.
          {world.aliases.length > 0 && " Move or delete its aliases first."}
        </p>
        <FormDialog
          intent="archive-world"
          title="Archive this world?"
          trigger="Archive world"
          submitLabel="Archive"
          submitVariant="danger"
          result={actionData}
        >
          <p>
            <code>{world.id}</code> ({world.name}) goes offline for good. This can't be undone.
          </p>
        </FormDialog>
      </section>
    </article>
  );
}

function ServiceState({ name, states }: { name: ServiceName; states: WorldServiceStates | null }) {
  const rows = states ? stateRows(name, states) : null;
  if (!rows) {
    return <p className="empty">This world predates specs, so there's no state to show.</p>;
  }
  return (
    <dl className="facts">
      {rows.map(([label, value]) => (
        <div key={label} className="fact">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Row = [label: string, value: string];

function stateRows(name: ServiceName, states: WorldServiceStates): Row[] | null {
  switch (name) {
    case "slack":
      return states.slack ? slackRows(states.slack) : null;
    case "jira":
      return states.jira ? jiraRows(states.jira) : null;
    case "linear":
      return states.linear ? linearRows(states.linear) : null;
    case "google":
      return states.google ? googleRows(states.google) : null;
  }
}

function slackRows({ team, users, channels, apps }: SlackState): Row[] {
  return [
    ["Workspace", `${team.name} (${team.id})`],
    ["Users", list(users.map((user) => user.name))],
    ["Channels", list(channels.map((channel) => `#${channel.name}`))],
    [
      "Apps",
      list(
        apps.map(
          (app) =>
            `${app.manifest.display_information.name} (${app.install ? "installed" : "not installed"})`,
        ),
      ),
    ],
  ];
}

function jiraRows({ site, users, projects, issues, apps }: JiraState): Row[] {
  return [
    ["Site", site.name],
    ["Users", list(users.map((user) => user.name))],
    ["Projects", list(projects.map((project) => project.key))],
    ["Issues", count(issues.length, "issue")],
    ["Apps", list(apps.map((app) => app.name))],
  ];
}

function linearRows({ workspace, users, teams, issues, apps }: LinearState): Row[] {
  return [
    ["Workspace", workspace.name],
    ["Users", list(users.map((user) => user.name))],
    ["Teams", list(teams.map((team) => team.key))],
    ["Issues", count(issues.length, "issue")],
    ["Apps", list(apps.map((app) => app.name))],
  ];
}

function googleRows({ users, apps, files, grants }: GoogleState): Row[] {
  return [
    ["Users", list(users.map((user) => user.email))],
    ["Apps", list(apps.map((app) => app.name))],
    ["Files", count(files.length, "file")],
    ["Grants", count(grants.length, "grant")],
  ];
}

function list(items: string[]): string {
  return items.length ? items.join(", ") : "None";
}

function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}
