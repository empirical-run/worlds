import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { apiError, errorResponse, jsonResponse, security } from "@worlds/contract";
import { createKey, listKeys, revokeKey, type ApiKey } from "@worlds/db";

import type { AppEnv } from "../context";
import {
  ApiKeyCreatedSchema,
  ApiKeyCreateSchema,
  ApiKeyListSchema,
  ApiKeyParamsSchema,
  TeamHeaderSchema,
} from "../schemas";

const listApiKeys = createRoute({
  method: "get",
  path: "/api/team/api-keys",
  tags: ["API keys"],
  summary: "List API keys",
  description: "Active keys of a team, newest first. Secrets are never returned.",
  security,
  request: { headers: TeamHeaderSchema },
  responses: {
    200: jsonResponse("The team's keys", ApiKeyListSchema),
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("No team with that id is visible to you"),
  },
});

const createApiKey = createRoute({
  method: "post",
  path: "/api/team/api-keys",
  tags: ["API keys"],
  summary: "Create an API key",
  description: "Team members only, signed in. The response is the only time the secret is shown.",
  security,
  request: {
    headers: TeamHeaderSchema,
    body: { required: true, content: { "application/json": { schema: ApiKeyCreateSchema } } },
  },
  responses: {
    201: jsonResponse("The new key, with its secret", ApiKeyCreatedSchema),
    400: errorResponse("Invalid name"),
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Called with an API key"),
    404: errorResponse("No team with that id is visible to you"),
  },
});

const revokeApiKey = createRoute({
  method: "delete",
  path: "/api/team/api-keys/{keyId}",
  tags: ["API keys"],
  summary: "Revoke an API key",
  description: "Team members only, signed in. The key stops working immediately.",
  security,
  request: { headers: TeamHeaderSchema, params: ApiKeyParamsSchema },
  responses: {
    204: { description: "Revoked" },
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Called with an API key"),
    404: errorResponse("No such active key in a team visible to you"),
  },
});

function apiKeyJson(key: ApiKey) {
  return {
    id: key.id,
    name: key.name,
    prefix: key.prefix,
    created_by: key.createdBy,
    created_at: key.createdAt.toISOString(),
    updated_at: key.updatedAt.toISOString(),
    last_used_at: key.lastUsedAt?.toISOString() ?? null,
  };
}

const KEYS_NEED_SESSION =
  "API keys cannot manage API keys. Sign in and use Settings on makeworlds.dev.";

export const apiKeys = new OpenAPIHono<AppEnv>()
  .openapi(listApiKeys, async (c) => {
    const access = c.var.team;
    const keys = await listKeys(c.var.db, access.team.id);
    return c.json({ api_keys: keys.map(apiKeyJson) }, 200);
  })
  .openapi(createApiKey, async (c) => {
    const { caller } = c.var;
    const access = c.var.team;
    if (caller.kind === "key") {
      return c.json(apiError("forbidden", KEYS_NEED_SESSION), 403);
    }
    const { apiKey, secret } = await createKey(
      c.var.db,
      access.team.id,
      caller.user.id,
      c.req.valid("json").name,
    );
    return c.json({ ...apiKeyJson(apiKey), secret }, 201);
  })
  .openapi(revokeApiKey, async (c) => {
    const { keyId } = c.req.valid("param");
    const access = c.var.team;
    if (c.var.caller.kind === "key") {
      return c.json(apiError("forbidden", KEYS_NEED_SESSION), 403);
    }
    if (!(await revokeKey(c.var.db, access.team.id, keyId))) {
      return c.json(apiError("not_found", "No active key with that id in this team."), 404);
    }
    return c.body(null, 204);
  });
