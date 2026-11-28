import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { apiError, errorResponse, jsonResponse, security } from "@worlds/contract";
import {
  aliasByName,
  aliasHistory,
  createAlias,
  deleteAlias,
  listAliases,
  moveAlias,
  newestAliasOf,
  serviceHostname,
  type Actor,
  type Alias,
  type AliasHistoryEntry,
  type AliasWithWorld,
  type World,
} from "@worlds/db";
import { worldServices, worldUrls } from "@worlds/services";

import type { AppEnv, Caller } from "../context";
import {
  AliasCreateSchema,
  AliasDetailSchema,
  AliasListSchema,
  AliasParamsSchema,
  AliasSchema,
  AliasUpdateSchema,
} from "../schemas";
import { accessibleTeam, accessibleTeams, visibleWorld } from "../teams";

const listAliasesRoute = createRoute({
  method: "get",
  path: "/api/aliases",
  tags: ["Aliases"],
  summary: "List aliases",
  description: "Aliases in the teams you can see, by name.",
  security,
  responses: {
    200: jsonResponse("Your aliases", AliasListSchema),
    401: errorResponse("Missing or invalid credentials"),
  },
});

const createAliasRoute = createRoute({
  method: "post",
  path: "/api/aliases",
  tags: ["Aliases"],
  summary: "Create an alias",
  description:
    "Points a new alias at a world. The alias belongs to the world's team. Alias names are unique across all teams.",
  security,
  request: {
    body: { required: true, content: { "application/json": { schema: AliasCreateSchema } } },
  },
  responses: {
    201: jsonResponse("The new alias", AliasSchema),
    400: errorResponse("Invalid name or world id"),
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("No world with that id is visible to you"),
    409: errorResponse("The name is taken"),
  },
});

const getAliasRoute = createRoute({
  method: "get",
  path: "/api/aliases/{name}",
  tags: ["Aliases"],
  summary: "Get an alias",
  description: "The alias with its change history.",
  security,
  request: { params: AliasParamsSchema },
  responses: {
    200: jsonResponse("The alias", AliasDetailSchema),
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("No alias with that name is visible to you"),
  },
});

const moveAliasRoute = createRoute({
  method: "patch",
  path: "/api/aliases/{name}",
  tags: ["Aliases"],
  summary: "Move an alias",
  description:
    "Points the alias at another world in its team. Its URLs serve the new world from the next request. State does not move with it: OAuth installs and tokens stay in the old world.",
  security,
  request: {
    params: AliasParamsSchema,
    body: { required: true, content: { "application/json": { schema: AliasUpdateSchema } } },
  },
  responses: {
    200: jsonResponse("The moved alias", AliasSchema),
    400: errorResponse("Invalid world id, or the world is in another team"),
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("No alias with that name, or no world with that id, is visible to you"),
  },
});

const deleteAliasRoute = createRoute({
  method: "delete",
  path: "/api/aliases/{name}",
  tags: ["Aliases"],
  summary: "Delete an alias",
  description:
    "Its URLs stop working and the name is free for anyone to take. The team keeps the alias's history.",
  security,
  request: { params: AliasParamsSchema },
  responses: {
    204: { description: "Deleted" },
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("No alias with that name is visible to you"),
  },
});

const NOT_VISIBLE = "No alias with that name is visible to you.";
const NO_WORLD = "No world with that id is visible to you.";

export const aliases = new OpenAPIHono<AppEnv>()
  .openapi(listAliasesRoute, async (c) => {
    const teams = await accessibleTeams(c.var.db, c.var.caller);
    const found = await listAliases(
      c.var.db,
      teams.map(({ team }) => team.id),
    );
    return c.json(
      { aliases: found.map((row) => aliasJson(row.alias, row.world, c.env.WORLDS_DOMAIN)) },
      200,
    );
  })
  .openapi(createAliasRoute, async (c) => {
    const { name, world_id } = c.req.valid("json");
    const world = await visibleWorld(c, world_id);
    if (!world) {
      return c.json(apiError("not_found", NO_WORLD), 404);
    }
    const alias = await createAlias(
      c.var.db,
      { name, teamId: world.teamId, worldId: world.id },
      actor(c.var.caller),
    );
    if (!alias) {
      return c.json(apiError("alias_taken", `The alias ${name} is taken.`), 409);
    }
    await presentAlias(c, world.id);
    return c.json(aliasJson(alias, world, c.env.WORLDS_DOMAIN), 201);
  })
  .openapi(getAliasRoute, async (c) => {
    const found = await visibleAlias(c, c.req.valid("param").name);
    if (!found) {
      return c.json(apiError("not_found", NOT_VISIBLE), 404);
    }
    const history = await aliasHistory(c.var.db, found.alias.teamId, found.alias.name);
    return c.json(
      {
        ...aliasJson(found.alias, found.world, c.env.WORLDS_DOMAIN),
        changes: history.map(changeJson),
      },
      200,
    );
  })
  .openapi(moveAliasRoute, async (c) => {
    const found = await visibleAlias(c, c.req.valid("param").name);
    if (!found) {
      return c.json(apiError("not_found", NOT_VISIBLE), 404);
    }
    const world = await visibleWorld(c, c.req.valid("json").world_id);
    if (!world) {
      return c.json(apiError("not_found", NO_WORLD), 404);
    }
    if (world.teamId !== found.alias.teamId) {
      return c.json(
        apiError("invalid_request", "An alias can only point at worlds in its own team."),
        400,
      );
    }
    if (world.id === found.world.id) {
      return c.json(aliasJson(found.alias, world, c.env.WORLDS_DOMAIN), 200);
    }
    const moved = await moveAlias(c.var.db, found.alias, world.id, actor(c.var.caller));
    await presentAlias(c, found.world.id);
    await presentAlias(c, world.id);
    return c.json(aliasJson(moved, world, c.env.WORLDS_DOMAIN), 200);
  })
  .openapi(deleteAliasRoute, async (c) => {
    const found = await visibleAlias(c, c.req.valid("param").name);
    if (!found) {
      return c.json(apiError("not_found", NOT_VISIBLE), 404);
    }
    await deleteAlias(c.var.db, found.alias, actor(c.var.caller));
    await presentAlias(c, found.world.id);
    return c.body(null, 204);
  });

async function visibleAlias(
  c: { var: AppEnv["Variables"] },
  name: string,
): Promise<AliasWithWorld | null> {
  const found = await aliasByName(c.var.db, name);
  if (!found) {
    return null;
  }
  return (await accessibleTeam(c.var.db, c.var.caller, found.alias.teamId)) ? found : null;
}

async function presentAlias(
  c: { var: AppEnv["Variables"]; env: AppEnv["Bindings"] },
  worldId: string,
): Promise<void> {
  await c.env.WORLDS.setAlias(worldId, await newestAliasOf(c.var.db, worldId));
}

function actor(caller: Caller): Actor {
  return caller.kind === "user"
    ? { userId: caller.user.id, keyId: null }
    : { userId: null, keyId: caller.key.id };
}

function aliasJson(alias: Alias, world: World, domain: string) {
  const origin = (host: string) => `https://${serviceHostname(alias.name, host, domain)}`;
  return {
    name: alias.name,
    team_id: alias.teamId,
    world_id: alias.worldId,
    created_by: alias.createdBy,
    services: worldServices(origin, world.services),
    ...worldUrls(origin, world.services),
    created_at: alias.createdAt.toISOString(),
    updated_at: alias.updatedAt.toISOString(),
  };
}

function changeJson(row: AliasHistoryEntry) {
  const { change } = row;
  return {
    id: change.id,
    from_world_id: change.fromWorldId,
    to_world_id: change.toWorldId,
    changed_by: changedBy(row),
    created_at: change.createdAt.toISOString(),
  };
}

function changedBy({ change, userName, userEmail, keyName }: AliasHistoryEntry) {
  if (change.changedByUser && userEmail) {
    return { type: "user" as const, id: change.changedByUser, name: userName ?? userEmail };
  }
  if (change.changedByKey && keyName) {
    return { type: "api_key" as const, id: change.changedByKey, name: keyName };
  }
  return null;
}
