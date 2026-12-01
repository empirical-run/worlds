import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { apiError, errorResponse, jsonResponse, security } from "@worlds/contract";
import {
  aliasesForWorlds,
  archiveWorld,
  createWorld,
  listWorlds,
  worldHost,
  type Db,
  type World,
} from "@worlds/db";
import {
  presentStates,
  serviceTitles,
  specifiedServices,
  specProblems,
  withSpecs,
  worldServices,
} from "@worlds/services";

import type { AppEnv } from "../context";
import {
  WorldCreatedSchema,
  TeamHeaderSchema,
  WorldCreateSchema,
  WorldListSchema,
  WorldParamsSchema,
  WorldSchema,
  WorldSpecSchema,
} from "../schemas";
import { accessibleTeams, visibleWorld } from "../teams";

const listWorldsRoute = createRoute({
  method: "get",
  path: "/api/worlds",
  tags: ["Worlds"],
  summary: "List worlds",
  description: "Worlds in the teams you can see, newest first. Archived worlds are not listed.",
  security,
  responses: {
    200: jsonResponse("Your worlds", WorldListSchema),
    401: errorResponse("Missing or invalid credentials"),
  },
});

const createWorldRoute = createRoute({
  method: "post",
  path: "/api/worlds",
  tags: ["Worlds"],
  summary: "Create a world",
  description: `A new world with a spec for each service it should have (${serviceTitles("and")}). Point your app at the returned URLs.`,
  security,
  request: {
    headers: TeamHeaderSchema,
    body: { required: true, content: { "application/json": { schema: WorldCreateSchema } } },
  },
  responses: {
    201: jsonResponse(
      "The new world, with each service's effective spec (generated ids, credentials and tokens filled in)",
      WorldCreatedSchema,
    ),
    400: errorResponse(
      `Invalid name, no service spec, an invalid ${serviceTitles("or")} spec, or no x-team-id while in several teams`,
    ),
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("You are not in any team, or not in the x-team-id team"),
  },
});

const getWorldRoute = createRoute({
  method: "get",
  path: "/api/worlds/{worldId}",
  tags: ["Worlds"],
  summary: "Get a world",
  security,
  request: { params: WorldParamsSchema },
  responses: {
    200: jsonResponse("The world", WorldSchema),
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("No world with that id is visible to you"),
  },
});

const getWorldSpecRoute = createRoute({
  method: "get",
  path: "/api/worlds/{worldId}/spec",
  tags: ["Worlds"],
  summary: "Get a world's spec",
  description:
    "The spec the world was created from, with generated ids, credentials and tokens filled in. Create a world from it to get an identical one.",
  security,
  request: { params: WorldParamsSchema },
  responses: {
    200: jsonResponse("The world's spec", WorldSpecSchema),
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("No world with that id is visible to you, or it predates world specs"),
  },
});

const archiveWorldRoute = createRoute({
  method: "post",
  path: "/api/worlds/{worldId}/archive",
  tags: ["Worlds"],
  summary: "Archive a world",
  description:
    "Takes the world offline for good: it leaves the list, its URLs stop working and pending event deliveries are dropped. Archiving cannot be undone.",
  security,
  request: { params: WorldParamsSchema },
  responses: {
    204: { description: "Archived" },
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("No world with that id is visible to you"),
    409: errorResponse("An alias points at the world. Move or delete it first."),
  },
});

function worldJson(world: World, domain: string, aliases: string[]) {
  return {
    id: world.id,
    name: world.name,
    team_id: world.teamId,
    created_by: world.createdBy,
    aliases,
    services: worldServices(origins(world, domain), world.services),
    created_at: world.createdAt.toISOString(),
    updated_at: world.updatedAt.toISOString(),
  };
}

function origins(world: World, domain: string) {
  return (host: string) => `https://${worldHost(world.id, host, domain)}`;
}

const NOT_VISIBLE = "No world with that id is visible to you.";

const NO_SERVICE = `A world needs a ${serviceTitles("or")} spec.`;

export const worlds = new OpenAPIHono<AppEnv>()
  .openapi(listWorldsRoute, async (c) => {
    const teams = await accessibleTeams(c.var.db, c.var.caller);
    const found = await listWorlds(
      c.var.db,
      teams.map(({ team }) => team.id),
    );
    const names = await aliasNames(
      c.var.db,
      found.map((world) => world.id),
    );
    return c.json(
      {
        worlds: found.map((world) =>
          worldJson(world, c.env.WORLDS_DOMAIN, names.get(world.id) ?? []),
        ),
      },
      200,
    );
  })
  .openapi(createWorldRoute, async (c) => {
    const { caller, db } = c.var;
    const body = c.req.valid("json");
    const { name, services: specs } = body;
    const teamId = c.req.valid("header")["x-team-id"];
    const teams = await accessibleTeams(db, caller);
    if (!teamId && teams.length > 1) {
      return c.json(
        apiError(
          "invalid_request",
          "You are in several teams. Send the world's team as an x-team-id header.",
        ),
        400,
      );
    }
    const target = teamId ? teams.find(({ team }) => team.id === teamId) : teams[0];
    if (!target) {
      return c.json(
        apiError(
          "not_found",
          teamId ? "No team with that id is visible to you." : "You are not in any team.",
        ),
        404,
      );
    }
    const services = specifiedServices(specs);
    if (!services.length) {
      return c.json(apiError("invalid_request", NO_SERVICE), 400);
    }
    const problem = specProblems(specs)[0];
    if (problem) {
      return c.json(apiError("invalid_request", problem), 400);
    }
    const createdBy = caller.kind === "user" ? caller.user.id : null;
    const world = await createWorld(db, target.team.id, createdBy, name, services);
    const states = await c.env.WORLDS.setup(world.id, specs);
    const created = worldJson(world, c.env.WORLDS_DOMAIN, []);
    return c.json({ ...created, services: withSpecs(created.services, states) }, 201);
  })
  .openapi(getWorldRoute, async (c) => {
    const world = await visibleWorld(c, c.req.valid("param").worldId);
    if (!world) {
      return c.json(apiError("not_found", NOT_VISIBLE), 404);
    }
    const names = await aliasNames(c.var.db, [world.id]);
    return c.json(worldJson(world, c.env.WORLDS_DOMAIN, names.get(world.id) ?? []), 200);
  })
  .openapi(getWorldSpecRoute, async (c) => {
    const world = await visibleWorld(c, c.req.valid("param").worldId);
    const states = world ? await c.env.WORLDS.states(world.id) : null;
    if (!states || Object.values(states).every((state) => state === null)) {
      return c.json(apiError("not_found", NOT_VISIBLE), 404);
    }
    return c.json({ services: presentStates(states) }, 200);
  })
  .openapi(archiveWorldRoute, async (c) => {
    const world = await visibleWorld(c, c.req.valid("param").worldId);
    if (!world) {
      return c.json(apiError("not_found", NOT_VISIBLE), 404);
    }
    const [alias] = await aliasesForWorlds(c.var.db, [world.id]);
    if (alias) {
      return c.json(
        apiError(
          "world_has_alias",
          `The alias ${alias.name} points at this world. Move or delete it first.`,
        ),
        409,
      );
    }
    await archiveWorld(c.var.db, world.id);
    await c.env.WORLDS.archive(world.id);
    return c.body(null, 204);
  });

async function aliasNames(db: Db, worldIds: string[]): Promise<Map<string, string[]>> {
  const names = new Map<string, string[]>();
  for (const alias of await aliasesForWorlds(db, worldIds)) {
    names.set(alias.worldId, [...(names.get(alias.worldId) ?? []), alias.name]);
  }
  return names;
}
