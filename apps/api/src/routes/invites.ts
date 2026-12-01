import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { apiError, errorResponse, jsonResponse, security } from "@worlds/contract";
import {
  createInvite,
  inviteForToken,
  joinTeam,
  listInvites,
  revokeInvite,
  teamsForUser,
  type Invite,
} from "@worlds/db";
import type { Context } from "hono";

import type { AppEnv } from "../context";
import {
  InviteCreatedSchema,
  InviteDetailsSchema,
  InviteListSchema,
  InviteParamsSchema,
  InviteTokenParamsSchema,
  TeamHeaderSchema,
  TeamSchema,
} from "../schemas";
import { teamJson } from "../teams";

const OWNERS_ONLY = "Team owners only, signed in. API keys cannot manage invites.";

const listInvitesRoute = createRoute({
  method: "get",
  path: "/api/team/invites",
  tags: ["Invites"],
  summary: "List invites",
  description: `Open invites of the team, newest first. ${OWNERS_ONLY}`,
  security,
  request: { headers: TeamHeaderSchema },
  responses: {
    200: jsonResponse("The team's open invites", InviteListSchema),
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Not a team owner, or called with an API key"),
    404: errorResponse("No team with that id is visible to you"),
  },
});

const createInviteRoute = createRoute({
  method: "post",
  path: "/api/team/invites",
  tags: ["Invites"],
  summary: "Create an invite",
  description: `A link that joins the team as a member, for 7 days and any number of people. The response is the only time the link is shown. ${OWNERS_ONLY}`,
  security,
  request: { headers: TeamHeaderSchema },
  responses: {
    201: jsonResponse("The new invite, with its link", InviteCreatedSchema),
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Not a team owner, or called with an API key"),
    404: errorResponse("No team with that id is visible to you"),
  },
});

const revokeInviteRoute = createRoute({
  method: "delete",
  path: "/api/team/invites/{inviteId}",
  tags: ["Invites"],
  summary: "Revoke an invite",
  description: `The link stops working immediately. People who joined stay in the team. ${OWNERS_ONLY}`,
  security,
  request: { headers: TeamHeaderSchema, params: InviteParamsSchema },
  responses: {
    204: { description: "Revoked" },
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Not a team owner, or called with an API key"),
    404: errorResponse("No open invite with that id in the team"),
  },
});

const getInviteRoute = createRoute({
  method: "get",
  path: "/api/invites/{token}",
  tags: ["Invites"],
  summary: "Get an invite",
  description: "The team an invite link joins. Signed in only, and takes no x-team-id.",
  security,
  request: { params: InviteTokenParamsSchema },
  responses: {
    200: jsonResponse("The invite's team", InviteDetailsSchema),
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Called with an API key"),
    404: errorResponse("No open invite with that link"),
  },
});

const acceptInviteRoute = createRoute({
  method: "post",
  path: "/api/invites/{token}/accept",
  tags: ["Invites"],
  summary: "Accept an invite",
  description:
    "Joins the invite's team as a member. Already in the team, you keep your role. Signed in only, and takes no x-team-id.",
  security,
  request: { params: InviteTokenParamsSchema },
  responses: {
    200: jsonResponse("The team you are now in", TeamSchema),
    401: errorResponse("Missing or invalid credentials"),
    403: errorResponse("Called with an API key"),
    404: errorResponse("No open invite with that link"),
  },
});

function inviteJson(invite: Invite) {
  return {
    id: invite.id,
    team_id: invite.teamId,
    created_by: invite.createdBy,
    expires_at: invite.expiresAt.toISOString(),
    created_at: invite.createdAt.toISOString(),
  };
}

function ownerProblem(c: Context<AppEnv>) {
  if (c.var.caller.kind === "key" || c.var.team.role !== "owner") {
    return c.json(apiError("forbidden", OWNERS_ONLY), 403);
  }
  return null;
}

const NO_INVITE = "No open invite with that link. It may have expired or been revoked.";
const KEYS_CANNOT_JOIN = "API keys cannot join teams. Sign in and open the link.";

export const invites = new OpenAPIHono<AppEnv>()
  .openapi(listInvitesRoute, async (c) => {
    const problem = ownerProblem(c);
    if (problem) {
      return problem;
    }
    const open = await listInvites(c.var.db, c.var.team.team.id);
    return c.json({ invites: open.map(inviteJson) }, 200);
  })
  .openapi(createInviteRoute, async (c) => {
    const { caller } = c.var;
    if (caller.kind === "key" || c.var.team.role !== "owner") {
      return c.json(apiError("forbidden", OWNERS_ONLY), 403);
    }
    const { invite, token } = await createInvite(c.var.db, c.var.team.team.id, caller.user.id);
    const url = new URL(`/invite/${token}`, c.req.url).toString();
    return c.json({ ...inviteJson(invite), token, url }, 201);
  })
  .openapi(revokeInviteRoute, async (c) => {
    const problem = ownerProblem(c);
    if (problem) {
      return problem;
    }
    const revoked = await revokeInvite(c.var.db, c.var.team.team.id, c.req.valid("param").inviteId);
    if (!revoked) {
      return c.json(apiError("not_found", "No open invite with that id in the team."), 404);
    }
    return c.body(null, 204);
  })
  .openapi(getInviteRoute, async (c) => {
    const { caller } = c.var;
    if (caller.kind === "key") {
      return c.json(apiError("forbidden", KEYS_CANNOT_JOIN), 403);
    }
    const found = await inviteForToken(c.var.db, c.req.valid("param").token);
    if (!found) {
      return c.json(apiError("not_found", NO_INVITE), 404);
    }
    const teams = await teamsForUser(c.var.db, caller.user.id);
    return c.json(
      {
        team: { id: found.team.id, name: found.team.name },
        expires_at: found.invite.expiresAt.toISOString(),
        member: teams.some(({ team }) => team.id === found.team.id),
      },
      200,
    );
  })
  .openapi(acceptInviteRoute, async (c) => {
    const { caller } = c.var;
    if (caller.kind === "key") {
      return c.json(apiError("forbidden", KEYS_CANNOT_JOIN), 403);
    }
    const found = await inviteForToken(c.var.db, c.req.valid("param").token);
    if (!found) {
      return c.json(apiError("not_found", NO_INVITE), 404);
    }
    await joinTeam(c.var.db, found.team.id, caller.user.id);
    const membership = (await teamsForUser(c.var.db, caller.user.id)).find(
      ({ team }) => team.id === found.team.id,
    );
    if (!membership) {
      throw new Error(`user ${caller.user.id} did not join ${found.team.id}`);
    }
    return c.json(teamJson(membership), 200);
  });
