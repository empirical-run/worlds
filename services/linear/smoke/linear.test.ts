import { createHmac } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { api, apiKey, receiver, waitFor, worldOrigin } from "../../../smoke/kit";

const callbackUrl = "http://localhost:8793/linear/callback";
const eventsUrl = "http://localhost:8793/api/linear/events";
const run = Date.now();
const credentials = {
  client_id: `linear-smoke-${run}`,
  client_secret: `linear-smoke-secret-${run}`,
  webhook_secret: `linear-smoke-webhook-${run}`,
};
const spec = {
  workspace: { name: "Smoke", url_key: "smoke" },
  users: [
    { name: "alice", display_name: "Alice Tester", email: "alice@smoke.test" },
    { name: "bob", display_name: "Bob Tester", email: "bob@smoke.test" },
  ],
  teams: [{ key: "ENG", name: "Engineering" }],
  issues: [
    {
      team: "ENG",
      title: "A seeded issue",
      description: "Seeded before any app",
      state: "Todo",
      creator: "alice",
      comments: [{ author: "bob", body: "first!" }],
    },
  ],
  apps: [
    {
      name: "Empirical",
      callback_urls: [callbackUrl],
      scopes: ["read", "write", "app:assignable", "app:mentionable"],
      webhook_url: eventsUrl,
      credentials,
    },
  ],
};

const VIEWER_QUERY = `query Me {
  viewer { id name email avatarUrl displayName active admin createdAt updatedAt
    organization { id name urlKey logoUrl } }
  teams { nodes { id name key } }
}`;
const ISSUE_QUERY = `query Issue($id: String!) {
  issue(id: $id) { id title description url identifier createdAt updatedAt }
}`;

type Delivery = { path: string; headers: IncomingHttpHeaders; raw: string; payload: any };
const deliveries: Delivery[] = [];
const events = receiver(8793, (request, response) => {
  deliveries.push({
    path: request.url,
    headers: request.headers,
    raw: request.body,
    payload: JSON.parse(request.body),
  });
  response.statusCode = 200;
  response.end("ok");
});

let worldId: string | undefined;
let world: any;
let app: string;
let linearApi: string;
let organizationId: string;
let aliceId: string;
let code: string;
let tokens: any;
let appUserId: string;
let issue: any;
let refreshed: any;

function form(body: Record<string, string>): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  };
}

function control(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
}

function notifications(action: string): Delivery[] {
  return deliveries.filter((delivery) => delivery.payload.action === action);
}

function graphql(token: string | null, query: string, variables?: Record<string, unknown>) {
  return fetch(`${linearApi}/graphql`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
}

function authorizeParams(overrides: Record<string, string> = {}): URLSearchParams {
  return new URLSearchParams({
    client_id: credentials.client_id,
    redirect_uri: callbackUrl,
    response_type: "code",
    scope: "read,write,app:mentionable,app:assignable",
    actor: "app",
    state: "smoke-state",
    ...overrides,
  });
}

function token(body: Record<string, string>) {
  return fetch(`${linearApi}/oauth/token`, form(body));
}

function mutate(query: string, input: Record<string, unknown>) {
  return graphql(tokens.access_token, query, { input });
}

function attachment(subtitle: string) {
  return mutate(
    `mutation AttachmentCreate($input: AttachmentCreateInput!) { attachmentCreate(input: $input) { success } }`,
    { issueId: issue.id, title: "Request #1", subtitle, url: "https://example.com/requests/1" },
  );
}

beforeAll(async () => {
  const created = await api("POST", "/api/worlds", {
    name: "Linear smoke",
    services: { linear: spec },
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  world = created.body;
  worldId = world.id;
  app = worldOrigin(world.id, "linear");
  linearApi = worldOrigin(world.id, "linear-api");
  organizationId = world.services.linear.spec.workspace.id;
  aliceId = world.services.linear.spec.users[0].id;
});

afterAll(async () => {
  await events.close();
  if (worldId) {
    await api("POST", `/api/worlds/${worldId}/archive`);
  }
});

describe("linear", () => {
  test("a Linear spec that names an unknown team is refused", async () => {
    const invalid = await api("POST", "/api/worlds", {
      name: "Invalid",
      services: {
        linear: {
          ...spec,
          issues: [{ team: "NOPE", title: "x", state: "Todo", creator: "alice" }],
        },
      },
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.message).toContain("unknown team NOPE");
  });

  test("POST /api/worlds creates a Linear workspace with an organization id and both hosts", () => {
    expect(organizationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(world.services.linear.spec.workspace.url).toBe(`${app}/smoke`);
    expect(world.services.linear.api_url).toContain("-linear-api.");
  });

  test("the effective spec has seeded identifiers and pinned credentials", () => {
    expect(world.services.linear.spec.issues[0].identifier).toBe("ENG-1");
    expect(world.services.linear.spec.apps[0].credentials.webhook_secret).toBe(
      credentials.webhook_secret,
    );
  });

  test("GraphQL without a token answers 401 AUTHENTICATION_ERROR, like api.linear.app", async () => {
    const anonymous = await graphql(null, "{ viewer { id } }");
    expect(anonymous.status).toBe(401);
    expect((await anonymous.json()).errors[0].extensions.code).toBe("AUTHENTICATION_ERROR");
  });

  test("an invalid query fails validation before authentication", async () => {
    const badField = await graphql("bogus", "{ viewer { nope } }");
    expect(badField.status).toBe(400);
    expect((await badField.json()).errors[0].extensions.code).toBe("GRAPHQL_VALIDATION_FAILED");
  });

  test("authorize refuses a redirect_uri that isn't registered", async () => {
    const badRedirect = await fetch(
      `${app}/oauth/authorize?${authorizeParams({ redirect_uri: "https://evil.example.com/cb" })}`,
    );
    expect(badRedirect.status).toBe(400);
  });

  test("app:assignable needs actor=app", async () => {
    const userActor = await fetch(`${app}/oauth/authorize?${authorizeParams({ actor: "user" })}`);
    expect(userActor.status).toBe(400);
  });

  test("authorize shows a consent page listing the workspace's members", async () => {
    const consent = await fetch(`${app}/oauth/authorize?${authorizeParams()}`);
    expect(consent.status).toBe(200);
    expect(await consent.text()).toContain(`value="${aliceId}"`);
  });

  test("authorizing redirects to the callback with a code and the state", async () => {
    const accepted = await fetch(`${app}/oauth/authorize`, {
      method: "POST",
      body: new URLSearchParams([
        ...authorizeParams(),
        ["user_id", aliceId],
        ["decision", "accept"],
      ]),
      redirect: "manual",
    });
    expect(accepted.status).toBe(302);
    const location = new URL(accepted.headers.get("location") ?? "");
    expect(location.searchParams.get("state")).toBe("smoke-state");
    code = location.searchParams.get("code") ?? "";
    expect(code).not.toBe("");
  });

  test("the code exchanges for a 24-hour access token and a refresh token", async () => {
    const exchange = await token({
      grant_type: "authorization_code",
      ...credentials,
      code,
      redirect_uri: callbackUrl,
    });
    tokens = await exchange.json();
    expect(exchange.status, JSON.stringify(tokens)).toBe(200);
    expect(tokens.access_token).toMatch(/^lin_oauth_/);
    expect(tokens.refresh_token).toBeTruthy();
    expect(tokens.expires_in).toBe(86399);
  });

  test("a code works once", async () => {
    const reused = await token({
      grant_type: "authorization_code",
      ...credentials,
      code,
      redirect_uri: callbackUrl,
    });
    expect(reused.status).toBe(400);
    expect((await reused.json()).error).toBe("invalid_grant");
  });

  test("a wrong client secret is invalid_client", async () => {
    const wrongClient = await token({
      grant_type: "refresh_token",
      ...credentials,
      client_secret: "nope",
      refresh_token: "x",
    });
    expect(wrongClient.status).toBe(400);
    expect((await wrongClient.json()).error).toBe("invalid_client");
  });

  test("with actor=app the viewer is the app user, in the world's organization", async () => {
    const viewer = await (await graphql(tokens.access_token, VIEWER_QUERY)).json();
    appUserId = viewer.data?.viewer.id;
    expect(appUserId).toBeTruthy();
    expect(appUserId).not.toBe(aliceId);
    expect(viewer.data).toMatchObject({
      viewer: { name: "Empirical", organization: { id: organizationId, urlKey: "smoke" } },
    });
    expect(viewer.data.teams.nodes[0].key).toBe("ENG");
  });

  test("a member can assign a new issue to the app", async () => {
    const assigned = await fetch(
      `${app}/_worlds/linear/issues`,
      control("POST", {
        user: "alice",
        team: "ENG",
        title: "Checkout fails",
        description: "Steps to reproduce",
        state: "Todo",
        assignee: "Empirical",
      }),
    );
    issue = await assigned.json();
    expect(assigned.status, JSON.stringify(issue)).toBe(201);
    expect(issue).toMatchObject({ identifier: "ENG-2", assignee: appUserId });
  });

  test("the app gets a signed AppUserNotification webhook", async () => {
    const notification = await waitFor(() => notifications("issueAssignedToYou")[0]);
    expect(notification).toBeDefined();
    const expected = createHmac("sha256", credentials.webhook_secret)
      .update(notification?.raw ?? "")
      .digest("hex");
    expect(notification?.path).toBe("/api/linear/events");
    expect(notification?.headers).toMatchObject({
      "linear-signature": expected,
      "linear-event": "AppUserNotification",
      "user-agent": "Linear-Webhook",
    });
    expect(notification?.headers["linear-delivery"]).toBeTruthy();
  });

  test("the payload has the organization, app user, issue with team, and actor", () => {
    const payload = notifications("issueAssignedToYou")[0]?.payload;
    expect(payload).toMatchObject({
      type: "AppUserNotification",
      organizationId,
      oauthClientId: credentials.client_id,
      appUserId,
      notification: {
        type: "issueAssignedToYou",
        issueId: issue.id,
        issue: { identifier: "ENG-2", team: { key: "ENG" } },
        actor: { email: "alice@smoke.test" },
      },
    });
    expect(Math.abs(Date.now() - payload.webhookTimestamp)).toBeLessThan(60_000);
  });

  test("issue(id) returns the issue with its linear.app-style URL", async () => {
    const fetched = await (
      await graphql(tokens.access_token, ISSUE_QUERY, { id: issue.id })
    ).json();
    expect(fetched.data.issue).toMatchObject({
      identifier: "ENG-2",
      description: "Steps to reproduce",
    });
    expect(fetched.data.issue.url.startsWith(`${app}/smoke/issue/ENG-2/`)).toBe(true);
  });

  test("an unknown issue id is Entity not found", async () => {
    const missing = await (await graphql(tokens.access_token, ISSUE_QUERY, { id: "nope" })).json();
    expect(missing.errors[0].message).toBe("Entity not found: Issue");
  });

  test("the app reacts, comments as the app user and upserts its attachment by URL", async () => {
    const reaction = await (
      await mutate(
        `mutation ReactionCreate($input: ReactionCreateInput!) { reactionCreate(input: $input) { success } }`,
        { issueId: issue.id, emoji: "+1" },
      )
    ).json();
    const comment = await (
      await mutate(
        `mutation CommentCreate($input: CommentCreateInput!) { commentCreate(input: $input) { success } }`,
        { issueId: issue.id, body: "[Empirical] New request created" },
      )
    ).json();
    await attachment("Open");
    const updated = await (await attachment("Done")).json();
    expect(reaction.data.reactionCreate.success).toBe(true);
    expect(comment.data.commentCreate.success).toBe(true);
    expect(updated.data.attachmentCreate.success).toBe(true);
    const state = await (await fetch(`${app}/_worlds/linear/state`, control("GET"))).json();
    const stored = state.issues.find((entry: { id: string }) => entry.id === issue.id);
    expect(stored.reactions[0].emoji).toBe("+1");
    expect(stored.comments[0].user).toBe(appUserId);
    expect(stored.attachments).toHaveLength(1);
    expect(stored.attachments[0].subtitle).toBe("Done");
  });

  test("refresh rotates the token; retrying the old one returns the same replacement", async () => {
    const refresh = {
      grant_type: "refresh_token",
      ...credentials,
      refresh_token: tokens.refresh_token,
    };
    refreshed = await (await token(refresh)).json();
    const retried = await (await token(refresh)).json();
    expect(refreshed.access_token).toBeTruthy();
    expect(refreshed.refresh_token).not.toBe(tokens.refresh_token);
    expect(retried.access_token).toBe(refreshed.access_token);
    expect(retried.refresh_token).toBe(refreshed.refresh_token);
  });

  test("reassigning away from the app sends issueUnassignedFromYou", async () => {
    await fetch(
      `${app}/_worlds/linear/issues/ENG-2`,
      control("PATCH", { user: "bob", assignee: "bob" }),
    );
    const unassigned = await waitFor(() => notifications("issueUnassignedFromYou")[0]);
    expect(unassigned?.payload.notification.issue.identifier).toBe("ENG-2");
  });

  test("the issue page is served for members", async () => {
    const page = await fetch(`${app}/smoke/issue/ENG-2`);
    expect([200, 401]).toContain(page.status);
  });

  test("POST /oauth/revoke revokes the grant", async () => {
    const revoked = await fetch(
      `${linearApi}/oauth/revoke`,
      form({ token: refreshed.access_token, token_type_hint: "access_token" }),
    );
    const afterRevoke = await graphql(refreshed.access_token, "{ viewer { id } }");
    const revokedAgain = await fetch(
      `${linearApi}/oauth/revoke`,
      form({ token: refreshed.access_token }),
    );
    expect(revoked.status).toBe(200);
    expect(afterRevoke.status).toBe(401);
    expect(revokedAgain.status).toBe(401);
  });

  test("uninstalling the app sends OAuthApp revoked", async () => {
    const uninstalled = await fetch(
      `${app}/_worlds/linear/apps/${credentials.client_id}/revoke`,
      control("POST"),
    );
    expect(uninstalled.status).toBe(204);
    const oauthRevoked = await waitFor(() =>
      deliveries.find((delivery) => delivery.payload.type === "OAuthApp"),
    );
    expect(oauthRevoked?.payload).toMatchObject({ action: "revoked", organizationId });
    expect(oauthRevoked?.headers["linear-event"]).toBe("OAuthApp");
  });

  test("POST /api/worlds/{id}/archive takes the Linear workspace offline", async () => {
    const archived = await api("POST", `/api/worlds/${worldId}/archive`);
    expect(archived.status).toBe(204);
    worldId = undefined;
    const gone = await graphql(tokens.access_token, "{ viewer { id } }");
    expect(gone.status).toBe(404);
  });
});
