import { redirect } from "react-router";

import { requireAccount } from "../account.server";
import { api } from "../api.server";
import { teamPath } from "../teams";
import type { Route } from "./+types/team-redirect";

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const { teams } = requireAccount(context, request);
  const { pathname } = new URL(request.url);
  const { worldId, name } = params;
  const owns = async (teamId: string) => {
    const client = api(context, request, teamId);
    if (worldId) {
      return (await client.GET("/api/worlds/{worldId}", { params: { path: { worldId } } })).data;
    }
    if (name) {
      return (await client.GET("/api/aliases/{name}", { params: { path: { name } } })).data;
    }
    return true;
  };
  for (const { team } of teams) {
    if (await owns(team.id)) {
      throw redirect(teamPath(team.id, pathname));
    }
  }
  throw teams.length ? new Response("Not found.", { status: 404 }) : redirect("/teams/new");
}
