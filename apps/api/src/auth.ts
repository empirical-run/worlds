import { apiError } from "@worlds/contract";
import {
  database,
  SESSION_COOKIE,
  teamById,
  teamsForUser,
  useKey,
  userForSession,
  type Db,
} from "@worlds/db";
import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";

import type { AppEnv, Caller, TeamAccess } from "./context";

const PUBLIC_PATHS = new Set(["/api/openapi.json"]);
const ACROSS_TEAMS_PATHS = new Set(["/api/teams"]);
const ACROSS_TEAMS_PREFIX = "/api/invites/";
export const TEAM_HEADER = "x-team-id";

export const authenticate: MiddlewareHandler<AppEnv> = async (c, next) => {
  const db = database(c.env.DB);
  c.set("db", db);
  if (PUBLIC_PATHS.has(c.req.path)) {
    return next();
  }

  const caller = await callerFor(c.req.header("authorization"), getCookie(c, SESSION_COOKIE), db);
  if (!caller) {
    return c.json(
      apiError("unauthorized", "Send an API key as Authorization: Bearer <key>, or sign in."),
      401,
    );
  }
  if (
    caller.kind === "user" &&
    c.req.method !== "GET" &&
    c.req.header("origin") !== new URL(c.req.url).origin
  ) {
    return c.json(
      apiError("forbidden", "Cross-site requests with a session are not allowed. Use an API key."),
      403,
    );
  }
  c.set("caller", caller);
  if (ACROSS_TEAMS_PATHS.has(c.req.path) || c.req.path.startsWith(ACROSS_TEAMS_PREFIX)) {
    return next();
  }
  const teamId = c.req.header(TEAM_HEADER);
  if (caller.kind === "user" && !teamId) {
    return c.json(
      apiError("invalid_request", `Signed in, send the team as an ${TEAM_HEADER} header.`),
      400,
    );
  }
  const team = await teamFor(db, caller, teamId);
  if (!team) {
    return c.json(apiError("not_found", "No team with that id is visible to you."), 404);
  }
  c.set("team", team);
  return next();
};

async function teamFor(
  db: Db,
  caller: Caller,
  teamId: string | undefined,
): Promise<TeamAccess | null> {
  if (caller.kind === "key") {
    if (teamId && teamId !== caller.key.teamId) {
      return null;
    }
    const team = await teamById(db, caller.key.teamId);
    return team ? { team, role: null } : null;
  }
  return (await teamsForUser(db, caller.user.id)).find(({ team }) => team.id === teamId) ?? null;
}

async function callerFor(
  authorization: string | undefined,
  session: string | undefined,
  db: Db,
): Promise<Caller | null> {
  if (authorization?.startsWith("Bearer ")) {
    const key = await useKey(db, authorization.slice("Bearer ".length).trim());
    return key ? { kind: "key", key } : null;
  }
  if (!session) {
    return null;
  }
  const user = await userForSession(db, session);
  return user ? { kind: "user", user } : null;
}
