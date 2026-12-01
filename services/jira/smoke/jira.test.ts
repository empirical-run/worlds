import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";

import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { api, apiKey, receiver, sleep, waitFor, worldOrigin } from "../../../smoke/kit";

const callbackUrl = "http://localhost:8789/jira/callback";
const eventsUrl = "http://localhost:8789/api/jira/events";
const run = Date.now();
const credentials = { client_id: `jira-smoke-${run}`, client_secret: `jira-smoke-secret-${run}` };
const scopes = "read:jira-work write:jira-work read:jira-user manage:jira-webhook offline_access";
const spec = {
  site: { name: "smoke" },
  users: [
    { name: "alice", display_name: "Alice Tester", email: "alice@smoke.test" },
    { name: "bob", display_name: "Bob Tester", email: "bob@smoke.test", hide_email: true },
  ],
  projects: [{ key: "WRLD", name: "Worlds" }],
  issues: [
    {
      project: "WRLD",
      summary: "A seeded issue",
      description: "Seeded before any app",
      labels: ["seed"],
      status: "To Do",
      reporter: "alice",
      comments: [{ author: "bob", body: "first!" }],
    },
  ],
  apps: [
    {
      name: "Smoke",
      callback_urls: ["http://localhost:8789/jira/callback"],
      scopes: ["read:jira-work", "write:jira-work", "read:jira-user", "manage:jira-webhook"],
      credentials,
    },
  ],
};

type Delivery = { path: string; headers: IncomingHttpHeaders; payload: any };
const deliveries: Delivery[] = [];
let events: { close: () => Promise<void> } | undefined;

let worldId: string | undefined;
let archived = false;
let world: any;
let site: string;
let auth: string;
let jiraApi: string;
let rest: string;
let cloudId: string;
let aliceId: string;
let code: string;
let tokens: any;
let refreshed: any;
let webhookId: number;
let labelled: any;
let plain: any;

function jwtValid(authorization: string | undefined, secret: string): boolean {
  const [header, payload, signature] = (authorization ?? "").replace(/^Bearer /, "").split(".");
  if (!header || !payload || !signature) {
    return false;
  }
  const expected = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return (
    expected.length === signature.length &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
  );
}

function json(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

function control(method: string, body?: unknown): RequestInit {
  return {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
}

function bearer(token: string, init: RequestInit = {}): RequestInit {
  return {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      "content-type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
  };
}

function eventsNamed(name: string): Delivery[] {
  return deliveries.filter((delivery) => delivery.payload.webhookEvent === name);
}

function authorizeParams(overrides: Record<string, string> = {}): URLSearchParams {
  return new URLSearchParams({
    audience: "api.atlassian.com",
    client_id: credentials.client_id,
    scope: scopes,
    redirect_uri: callbackUrl,
    state: "smoke-state",
    response_type: "code",
    prompt: "consent",
    ...overrides,
  });
}

function registerWebhook(url: string, webhooks: unknown[]): Promise<Response> {
  return fetch(
    `${rest}/webhook`,
    bearer(tokens.access_token, { method: "POST", body: JSON.stringify({ url, webhooks }) }),
  );
}

beforeAll(() => {
  events = receiver(8789, (request, response) => {
    deliveries.push({
      path: request.url,
      headers: request.headers,
      payload: JSON.parse(request.body || "{}"),
    });
    response.end("ok");
  });
});

afterAll(async () => {
  await events?.close();
  if (worldId && !archived) {
    await api("POST", `/api/worlds/${worldId}/archive`);
  }
});

describe("jira", () => {
  test("a Jira spec that names an unknown project is refused", async () => {
    const invalid = await api("POST", "/api/worlds", {
      name: "Invalid",
      services: {
        jira: {
          ...spec,
          issues: [{ project: "NOPE", summary: "x", status: "To Do", reporter: "alice" }],
        },
      },
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.message).toContain("unknown project NOPE");
  });

  test("POST /api/worlds seeds a Jira site with a random cloud id", async () => {
    const created = await api("POST", "/api/worlds", {
      name: "Jira smoke",
      services: { jira: spec },
    });
    world = created.body;
    worldId = world?.id;
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    site = worldOrigin(world.id, "jira");
    auth = worldOrigin(world.id, "jira-auth");
    jiraApi = worldOrigin(world.id, "jira-api");
    cloudId = world.services.jira.spec.site.cloud_id;
    rest = `${jiraApi}/ex/jira/${cloudId}/rest/api/3`;
    aliceId = world.services.jira.spec.users[0].account_id;
    expect(cloudId).toMatch(/^[0-9a-f-]{36}$/);
    expect(world.services.jira.spec.site.url).toBe(site);
  });

  test("the effective Jira spec has seeded issue keys and pinned credentials", () => {
    expect(world.services.jira.spec.issues[0].key).toBe("WRLD-1");
    expect(world.services.jira.spec.apps[0].credentials.client_id).toBe(credentials.client_id);
  });

  test("a world created with only a Jira spec has no Slack, and its UI is the Jira site", () => {
    expect(Object.keys(world.services)).toEqual(["jira"]);
    expect(world.services.jira.title).toBe("Jira");
    expect(world.services.jira.ui_url).toBe(world.services.jira.site_url);
    expect(world.services.jira.control_url).toBe(world.services.jira.site_url);
  });

  test("the Slack host of a world without Slack answers world_not_found", async () => {
    const noSlack = await fetch(`${worldOrigin(world.id, "slack")}/api/auth.test`, {
      method: "POST",
    });
    expect(noSlack.status).toBe(404);
    expect((await noSlack.json()).error).toBe("world_not_found");
  });

  test("GET /api/worlds/{id}/spec includes the Jira spec", async () => {
    const exported = await api("GET", `/api/worlds/${world.id}/spec`);
    expect(exported.body.services.jira.site.cloud_id).toBe(cloudId);
  });

  test("authorize refuses a redirect_uri that isn't a callback URL", async () => {
    const badRedirect = await fetch(
      `${auth}/authorize?${authorizeParams({ redirect_uri: "https://evil.example.com/jira/callback" })}`,
    );
    expect(badRedirect.status).toBe(400);
  });

  test("authorize refuses scopes the app wasn't given", async () => {
    const badScope = await fetch(
      `${auth}/authorize?${authorizeParams({ scope: "read:jira-work manage:jira-project" })}`,
    );
    expect(badScope.status).toBe(400);
  });

  test("authorize shows a consent page listing the world's users", async () => {
    const consent = await fetch(`${auth}/authorize?${authorizeParams()}`);
    expect(consent.status).toBe(200);
    expect(await consent.text()).toContain(`value="${aliceId}"`);
  });

  test("accepting redirects to the callback with a code and the state", async () => {
    const form = new URLSearchParams([
      ...authorizeParams(),
      ["account_id", aliceId],
      ["decision", "accept"],
    ]);
    const accepted = await fetch(`${auth}/authorize`, {
      method: "POST",
      body: form,
      redirect: "manual",
    });
    expect(accepted.status).toBe(302);
    const location = new URL(accepted.headers.get("location") ?? "");
    expect(location.origin + location.pathname).toBe(callbackUrl);
    expect(location.searchParams.get("state")).toBe("smoke-state");
    code = location.searchParams.get("code") ?? "";
    expect(code).toBeTruthy();
  });

  test("the code exchanges for access and refresh tokens", async () => {
    const exchange = await fetch(
      `${auth}/oauth/token`,
      json({ grant_type: "authorization_code", ...credentials, code, redirect_uri: callbackUrl }),
    );
    tokens = await exchange.json();
    expect(exchange.status, JSON.stringify(tokens)).toBe(200);
    expect(tokens.access_token).toBeTruthy();
    expect(tokens.refresh_token).toBeTruthy();
    expect(tokens.expires_in).toBe(3600);
  });

  test("a code works once", async () => {
    const reused = await fetch(
      `${auth}/oauth/token`,
      json({ grant_type: "authorization_code", ...credentials, code, redirect_uri: callbackUrl }),
    );
    expect(reused.status).toBe(403);
    expect((await reused.json()).error).toBe("invalid_grant");
  });

  test("a wrong client secret is refused", async () => {
    const wrongSecret = await fetch(
      `${auth}/oauth/token`,
      json({
        grant_type: "authorization_code",
        client_id: credentials.client_id,
        client_secret: "nope",
        code,
        redirect_uri: callbackUrl,
      }),
    );
    expect(wrongSecret.status).toBe(401);
  });

  test("accessible-resources lists the world's site", async () => {
    const resources = await (
      await fetch(`${jiraApi}/oauth/token/accessible-resources`, bearer(tokens.access_token))
    ).json();
    expect(resources).toHaveLength(1);
    expect(resources[0]).toMatchObject({ id: cloudId, url: site });
  });

  test("accessible-resources is only on the API host", async () => {
    const onAuthHost = await fetch(
      `${auth}/oauth/token/accessible-resources`,
      bearer(tokens.access_token),
    );
    expect(onAuthHost.status).toBe(404);
  });

  test("the site host refuses OAuth tokens, like *.atlassian.net", async () => {
    const onSite = await fetch(`${site}/rest/api/3/issue/WRLD-1`, bearer(tokens.access_token));
    expect(onSite.status).toBe(401);
  });

  test("another cloud id is not found", async () => {
    const wrongCloud = await fetch(
      `${jiraApi}/ex/jira/00000000-0000-0000-0000-000000000000/rest/api/3/issue/WRLD-1`,
      bearer(tokens.access_token),
    );
    expect(wrongCloud.status).toBe(404);
  });

  test("REST needs a token", async () => {
    expect((await fetch(`${rest}/issue/WRLD-1`)).status).toBe(401);
  });

  test("GET issue returns v3 JSON with an ADF description and comments", async () => {
    const seeded = await (await fetch(`${rest}/issue/WRLD-1`, bearer(tokens.access_token))).json();
    expect(seeded.key).toBe("WRLD-1");
    expect(seeded.fields.description.type).toBe("doc");
    expect(seeded.fields.comment.total).toBe(1);
  });

  test("GET user hides emailAddress when the user hides it", async () => {
    const alice = await (
      await fetch(`${rest}/user?accountId=${aliceId}`, bearer(tokens.access_token))
    ).json();
    const bob = await (
      await fetch(
        `${rest}/user?accountId=${world.services.jira.spec.users[1].account_id}`,
        bearer(tokens.access_token),
      )
    ).json();
    expect(alice.emailAddress).toBe(world.services.jira.spec.users[0].email);
    expect(bob.displayName).toBe("Bob Tester");
    expect(bob).not.toHaveProperty("emailAddress");
  });

  test("POST webhook registers a dynamic webhook", async () => {
    const register = await (
      await registerWebhook(eventsUrl, [
        {
          jqlFilter: 'labels = "empirical"',
          events: [
            "jira:issue_created",
            "jira:issue_updated",
            "jira:issue_deleted",
            "comment_created",
          ],
        },
      ])
    ).json();
    webhookId = register.webhookRegistrationResult[0].createdWebhookId;
    expect(webhookId).toBeTypeOf("number");
  });

  test("a second URL for the same user is refused", async () => {
    const secondUrl = await (
      await registerWebhook("http://localhost:8789/other", [
        { jqlFilter: "project = WRLD", events: ["jira:issue_created"] },
      ])
    ).json();
    expect(secondUrl.webhookRegistrationResult[0].errors[0]).toMatch(/^Only a single URL per user/);
  });

  test("unsupported JQL is refused", async () => {
    const badJql = await (
      await registerWebhook(eventsUrl, [
        { jqlFilter: "text ~ checkout", events: ["jira:issue_created"] },
      ])
    ).json();
    expect(badJql.webhookRegistrationResult[0].errors).toBeTruthy();
  });

  test("GET webhook lists it with url and expiry", async () => {
    const listed = await (await fetch(`${rest}/webhook`, bearer(tokens.access_token))).json();
    expect(listed.total).toBe(1);
    expect(listed.values[0].url).toBe(eventsUrl);
    expect(listed.values[0].expirationDate).toBeGreaterThan(Date.now());
  });

  test("creating a labelled issue sends jira:issue_created", async () => {
    labelled = await (
      await fetch(
        `${site}/_worlds/jira/issues`,
        control("POST", {
          user: "bob",
          project: "WRLD",
          summary: "Add a checkout test",
          status: "To Do",
          description: "Cover guest checkout",
          labels: ["empirical"],
        }),
      )
    ).json();
    const createdEvent = await waitFor(() => eventsNamed("jira:issue_created")[0]);
    expect(createdEvent?.path).toBe("/api/jira/events");
    expect(createdEvent?.payload).toMatchObject({
      issue: { key: labelled.key },
      issue_event_type_name: "issue_created",
    });
  });

  test("the delivery carries a JWT signed with the app's client secret", () => {
    const createdEvent = eventsNamed("jira:issue_created")[0];
    expect(jwtValid(createdEvent?.headers.authorization, credentials.client_secret)).toBe(true);
  });

  test("webhook issues are v2 JSON on the site host", () => {
    const createdEvent = eventsNamed("jira:issue_created")[0];
    expect(new URL(createdEvent?.payload.issue.self).origin).toBe(site);
    expect(createdEvent?.payload.issue.fields.description).toBe("Cover guest checkout");
  });

  test("the payload names the actor and the matched webhook", () => {
    const createdEvent = eventsNamed("jira:issue_created")[0];
    expect(createdEvent?.payload.user.displayName).toBe("Bob Tester");
    expect(createdEvent?.payload.matchedWebhookIds[0]).toBe(webhookId);
  });

  test("an issue outside the JQL sends nothing", async () => {
    plain = await (
      await fetch(
        `${site}/_worlds/jira/issues`,
        control("POST", { user: "alice", project: "WRLD", summary: "Unrelated", status: "To Do" }),
      )
    ).json();
    await sleep(500);
    expect(eventsNamed("jira:issue_created")).toHaveLength(1);
  });

  test("an empty summary is refused with the API's error shape", async () => {
    const emptySummary = await fetch(
      `${site}/_worlds/jira/issues`,
      control("POST", { user: "alice", project: "WRLD", summary: " ", status: "To Do" }),
    );
    expect(emptySummary.status).toBe(400);
    expect((await emptySummary.json()).error.code).toBe("invalid_request");
  });

  test("adding the label sends jira:issue_updated with a labels changelog", async () => {
    await fetch(
      `${site}/_worlds/jira/issues/${plain.key}`,
      control("PATCH", { user: "alice", labels: ["empirical"] }),
    );
    const updated = await waitFor(() => eventsNamed("jira:issue_updated")[0]);
    expect(updated?.payload.issue.key).toBe(plain.key);
    const labelsItem = updated?.payload.changelog.items.find(
      (item: { field: string }) => item.field === "labels",
    );
    expect(labelsItem).toMatchObject({ fromString: "", toString: "empirical" });
  });

  test("POST comment with an ADF body is created", async () => {
    const comment = await fetch(
      `${rest}/issue/${labelled.key}/comment`,
      bearer(tokens.access_token, {
        method: "POST",
        body: JSON.stringify({
          body: {
            type: "doc",
            version: 1,
            content: [
              {
                type: "paragraph",
                content: [
                  { type: "text", text: "[Empirical] New request created: " },
                  {
                    type: "text",
                    text: "Request #1",
                    marks: [{ type: "link", attrs: { href: "https://example.com/r/1" } }],
                  },
                ],
              },
            ],
          },
        }),
      }),
    );
    expect(comment.status).toBe(201);
  });

  test("a comment body that isn't ADF is refused", async () => {
    const badComment = await fetch(
      `${rest}/issue/${labelled.key}/comment`,
      bearer(tokens.access_token, { method: "POST", body: JSON.stringify({ body: "plain text" }) }),
    );
    expect(badComment.status).toBe(400);
  });

  test("the comment sends comment_created with a wiki-markup body", async () => {
    const commentEvent = await waitFor(() => eventsNamed("comment_created")[0]);
    expect(commentEvent?.payload.comment.body).toContain("[Request #1|https://example.com/r/1]");
  });

  test("the site shows the issue and its comments to the world's team", async () => {
    const page = await fetch(`${site}/browse/${labelled.key}`, control("GET"));
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Request #1");
  });

  test("the site needs a world team member", async () => {
    expect((await fetch(`${site}/browse/${labelled.key}`)).status).toBe(401);
  });

  test("refreshing rotates the refresh token", async () => {
    refreshed = await (
      await fetch(
        `${auth}/oauth/token`,
        json({ grant_type: "refresh_token", ...credentials, refresh_token: tokens.refresh_token }),
      )
    ).json();
    expect(refreshed.access_token).toBeTruthy();
    expect(refreshed.refresh_token).toBeTruthy();
    expect(refreshed.refresh_token).not.toBe(tokens.refresh_token);
  });

  test("the old refresh token still works inside the reuse window", async () => {
    const reusedRefresh = await fetch(
      `${auth}/oauth/token`,
      json({ grant_type: "refresh_token", ...credentials, refresh_token: tokens.refresh_token }),
    );
    expect(reusedRefresh.status).toBe(200);
  });

  test("an unknown refresh token is unauthorized_client", async () => {
    const unknownRefresh = await fetch(
      `${auth}/oauth/token`,
      json({ grant_type: "refresh_token", ...credentials, refresh_token: "nope" }),
    );
    expect(unknownRefresh.status).toBe(403);
    expect((await unknownRefresh.json()).error).toBe("unauthorized_client");
  });

  test("PUT webhook/refresh extends it by 30 days", async () => {
    const extended = await (
      await fetch(
        `${rest}/webhook/refresh`,
        bearer(refreshed.access_token, {
          method: "PUT",
          body: JSON.stringify({ webhookIds: [webhookId] }),
        }),
      )
    ).json();
    expect(extended.expirationDate).toBeGreaterThan(Date.now() + 29 * 24 * 3600 * 1000);
  });

  test("deleting an issue sends jira:issue_deleted", async () => {
    await fetch(`${site}/_worlds/jira/issues/${labelled.key}?user=alice`, control("DELETE"));
    const deletedEvent = await waitFor(() => eventsNamed("jira:issue_deleted")[0]);
    expect(deletedEvent?.payload.issue.key).toBe(labelled.key);
  });

  test("DELETE webhook removes it", async () => {
    const removed = await fetch(
      `${rest}/webhook`,
      bearer(refreshed.access_token, {
        method: "DELETE",
        body: JSON.stringify({ webhookIds: [webhookId] }),
      }),
    );
    expect(removed.status).toBe(202);
    const afterDelete = await (
      await fetch(`${rest}/webhook`, bearer(refreshed.access_token))
    ).json();
    expect(afterDelete.total).toBe(0);
  });

  test("every delivery is signed and identified", () => {
    expect(deliveries.length).toBeGreaterThan(0);
    for (const delivery of deliveries) {
      expect(jwtValid(delivery.headers.authorization, credentials.client_secret)).toBe(true);
      expect(delivery.headers["x-atlassian-webhook-identifier"]).toBeTruthy();
    }
  });

  test("POST /api/worlds/{id}/archive takes the Jira site offline", async () => {
    const archive = await api("POST", `/api/worlds/${world.id}/archive`);
    expect(archive.status).toBe(204);
    archived = true;
    const gone = await fetch(
      `${jiraApi}/oauth/token/accessible-resources`,
      bearer(refreshed.access_token),
    );
    expect(gone.status).toBe(404);
  });
});
