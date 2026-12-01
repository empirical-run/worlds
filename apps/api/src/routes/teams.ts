import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { apiError, errorResponse, jsonResponse, security } from "@worlds/contract";
import { createTeam, membersOf, removeMember, renameTeam } from "@worlds/db";

import type { AppEnv } from "../context";
import {
  MemberParamsSchema,
  TeamCreateSchema,
  TeamDetailSchema,
  TeamListSchema,
  TeamSchema,
  TeamUpdateSchema,
  TeamHeaderSchema,
} from "../schemas";
import { accessibleTeams, teamJson } from "../teams";

const listTeams = createRoute({
  method: "get",
  path: "/api/teams",
  tags: ["Teams"],
  summary: "List teams",
  description: "Teams you can see. With an API key, that is the key's team.",
  security,
  responses: {
    200: jsonResponse("Your teams", TeamListSchema),
    401: errorResponse("Missing or invalid credentials"),
  },
});

const createTeamRoute = createRoute({
  method: "post",
  path: "/api/teams",
  tags: ["Teams"],
  summary: "Create a team",
  description: "A new team with you as its owner. Signed in only. API keys cannot create teams.",
  security,
  request: {
    body: { required: true, content: { "application/json": { schema: TeamCreateSchema } } },
  },
  responses: {
    201: jsonResponse("The new team", TeamSchema),
    400: errorResponse("Invalid name"),
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Called with an API key"),
  },
});

const getTeam = createRoute({
  method: "get",
  path: "/api/team",
  tags: ["Teams"],
  summary: "Get a team",
  description: "One team and its members.",
  security,
  request: { headers: TeamHeaderSchema },
  responses: {
    200: jsonResponse("The team", TeamDetailSchema),
    401: errorResponse("Missing or invalid credentials"),
    404: errorResponse("No team with that id is visible to you"),
  },
});

const updateTeam = createRoute({
  method: "patch",
  path: "/api/team",
  tags: ["Teams"],
  summary: "Rename a team",
  description: "Team owners only, signed in. API keys cannot change teams.",
  security,
  request: {
    headers: TeamHeaderSchema,
    body: { required: true, content: { "application/json": { schema: TeamUpdateSchema } } },
  },
  responses: {
    200: jsonResponse("The renamed team", TeamSchema),
    400: errorResponse("Invalid name"),
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Not a team owner, or called with an API key"),
    404: errorResponse("No team with that id is visible to you"),
  },
});

const removeMemberRoute = createRoute({
  method: "delete",
  path: "/api/team/members/{userId}",
  tags: ["Teams"],
  summary: "Remove a member",
  description:
    "Owners remove anyone, and anyone removes themselves to leave the team. A team always keeps an owner, so its last owner can't be removed. Signed in only. API keys cannot change members.",
  security,
  request: { headers: TeamHeaderSchema, params: MemberParamsSchema },
  responses: {
    204: { description: "Removed" },
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Removing someone else without being an owner, or called with an API key"),
    404: errorResponse("No such member in the team"),
    409: errorResponse("The member is the team's last owner"),
  },
});

export const teams = new OpenAPIHono<AppEnv>()
  .openapi(listTeams, async (c) => {
    const visible = await accessibleTeams(c.var.db, c.var.caller);
    return c.json({ teams: visible.map(teamJson) }, 200);
  })
  .openapi(createTeamRoute, async (c) => {
    if (c.var.caller.kind === "key") {
      return c.json(apiError("forbidden", "API keys cannot create teams. Sign in."), 403);
    }
    const team = await createTeam(c.var.db, c.var.caller.user.id, c.req.valid("json").name);
    return c.json(teamJson({ team, role: "owner" }), 201);
  })
  .openapi(getTeam, async (c) => {
    const access = c.var.team;
    const members = await membersOf(c.var.db, access.team.id);
    return c.json(
      {
        ...teamJson(access),
        members: members.map(({ user, role }) => ({
          id: user.id,
          email: user.email,
          name: user.name,
          role,
        })),
      },
      200,
    );
  })
  .openapi(updateTeam, async (c) => {
    const access = c.var.team;
    if (c.var.caller.kind === "key") {
      return c.json(
        apiError("forbidden", "API keys cannot change teams. Sign in as a team owner."),
        403,
      );
    }
    if (access.role !== "owner") {
      return c.json(apiError("forbidden", "Only team owners can change the team."), 403);
    }
    const { name } = c.req.valid("json");
    const team = await renameTeam(c.var.db, access.team.id, name);
    return c.json(teamJson({ ...access, team }), 200);
  })
  .openapi(removeMemberRoute, async (c) => {
    const { caller, team } = c.var;
    if (caller.kind === "key") {
      return c.json(apiError("forbidden", "API keys cannot change members. Sign in."), 403);
    }
    const { userId } = c.req.valid("param");
    if (userId !== caller.user.id && team.role !== "owner") {
      return c.json(apiError("forbidden", "Only team owners can remove other members."), 403);
    }
    const removal = await removeMember(c.var.db, team.team.id, userId);
    if (removal === "not_member") {
      return c.json(apiError("not_found", "No member with that id in the team."), 404);
    }
    if (removal === "last_owner") {
      return c.json(
        apiError("last_owner", "A team needs an owner, and this is its last one."),
        409,
      );
    }
    return c.body(null, 204);
  });
