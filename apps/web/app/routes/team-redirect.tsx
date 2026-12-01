import { redirect } from "react-router";

import { requireAccount } from "../account.server";
import { api, orThrow } from "../api.server";
import { teamPath } from "../teams";
import type { Route } from "./+types/team-redirect";

export async function loader({ request, context, params }: Route.LoaderArgs) {
  const { teams } = requireAccount(context, request);
  const { pathname } = new URL(request.url);
  const client = api(context, request);
  const teamId = params.worldId
    ? orThrow(
        await client.GET("/api/worlds/{worldId}", {
          params: { path: { worldId: params.worldId } },
        }),
      ).team_id
    : params.name
      ? orThrow(
          await client.GET("/api/aliases/{name}", { params: { path: { name: params.name } } }),
        ).team_id
      : teams[0]?.team.id;
  throw redirect(teamId ? teamPath(teamId, pathname) : "/teams/new");
}
