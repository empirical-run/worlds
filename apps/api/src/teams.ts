import { liveWorld, teamById, teamsForUser, type Db, type World } from "@worlds/db";

import type { AppEnv, Caller, TeamAccess } from "./context";

export async function accessibleTeams(db: Db, caller: Caller): Promise<TeamAccess[]> {
  if (caller.kind === "user") {
    return teamsForUser(db, caller.user.id);
  }
  const team = await teamById(db, caller.key.teamId);
  return team ? [{ team, role: null }] : [];
}

export function teamInPath(access: TeamAccess, teamId: string): TeamAccess | null {
  return access.team.id === teamId ? access : null;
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
  return world?.teamId === c.var.team.team.id ? world : null;
}
