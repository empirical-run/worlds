import { liveWorld, teamById, teamsForUser, type Db, type World } from "@worlds/db";

import type { AppEnv, Caller, TeamAccess } from "./context";

export async function accessibleTeams(db: Db, caller: Caller): Promise<TeamAccess[]> {
  if (caller.kind === "user") {
    return teamsForUser(db, caller.user.id);
  }
  const team = await teamById(db, caller.key.teamId);
  return team ? [{ team, role: null }] : [];
}

export async function accessibleTeam(
  db: Db,
  caller: Caller,
  teamId: string,
): Promise<TeamAccess | null> {
  return (await accessibleTeams(db, caller)).find(({ team }) => team.id === teamId) ?? null;
}

export function teamJson({ team, role }: TeamAccess) {
  return {
    id: team.id,
    name: team.name,
    role,
    created_at: team.createdAt.toISOString(),
    updated_at: team.updatedAt.toISOString(),
  };
}

export async function visibleWorld(
  c: { var: AppEnv["Variables"] },
  worldId: string,
): Promise<World | null> {
  const world = await liveWorld(c.var.db, worldId);
  if (!world) {
    return null;
  }
  return (await accessibleTeam(c.var.db, c.var.caller, world.teamId)) ? world : null;
}
