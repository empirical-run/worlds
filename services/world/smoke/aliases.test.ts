import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { api, apiKey, worldOrigin } from "../../../smoke/kit";

const run = Date.now().toString(36);
const alias = `smoke${run}`;
const alphaToken = `xoxp-alias-alpha-${run}`;
const betaToken = `xoxp-alias-beta-${run}`;

type World = { id: string };
let alpha: World;
let beta: World;

function slackSpec(team: string, token: string) {
  return {
    team: { name: team, domain: team.toLowerCase() },
    users: [{ name: "alice", real_name: "Alice Tester", email: "alice@smoke.test", token }],
    channels: [{ name: "general", members: ["alice"] }],
  };
}

async function createWorld(name: string, specs: Record<string, unknown>): Promise<World> {
  const created = await api("POST", "/api/worlds", { name, services: specs });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  return created.body;
}

async function slack(label: string, method: string, token?: string, args?: Record<string, string>) {
  return fetch(`${worldOrigin(label, "slack")}/api/${method}`, {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: args ? new URLSearchParams(args) : undefined,
  });
}

async function uploadOrigin(label: string, token: string): Promise<string> {
  const response = await slack(label, "files.getUploadURLExternal", token, {
    filename: "smoke.txt",
    length: "5",
  });
  const body = await response.json();
  expect(body.ok, JSON.stringify(body)).toBe(true);
  return new URL(body.upload_url).origin;
}

function jiraState(label: string) {
  return fetch(`${worldOrigin(label, "jira")}/_worlds/jira/state`, {
    headers: { authorization: `Bearer ${apiKey}` },
  });
}

beforeAll(async () => {
  alpha = await createWorld("Alias smoke alpha", {
    slack: slackSpec("Alpha", alphaToken),
    jira: {
      site: { name: "alpha" },
      users: [{ name: "alice", display_name: "Alice", email: "alice@smoke.test" }],
      projects: [{ key: "ALP", name: "Alpha" }],
    },
  });
  beta = await createWorld("Alias smoke beta", { slack: slackSpec("Beta", betaToken) });
});

afterAll(async () => {
  await api("DELETE", `/api/aliases/${alias}`);
  await api("POST", `/api/worlds/${alpha.id}/archive`);
  await api("POST", `/api/worlds/${beta.id}/archive`);
});

describe("aliases", () => {
  test.each(["Preview", "p", "pre-view", "abcdefghij", "9lives"])(
    "the name %s is refused",
    async (name) => {
      expect((await api("POST", "/api/aliases", { name, world_id: alpha.id })).status).toBe(400);
    },
  );

  test("POST /api/aliases points an alias at a world", async () => {
    const created = await api("POST", "/api/aliases", { name: alias, world_id: alpha.id });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body).toMatchObject({
      world_id: alpha.id,
      services: {
        slack: { api_url: `https://${alias}-slack.makeworlds.dev/api/` },
        jira: { site_url: `https://${alias}-jira.makeworlds.dev` },
      },
    });
    expect(Object.keys(created.body.services)).toEqual(["slack", "jira"]);
  });

  test("alias names are unique", async () => {
    const again = await api("POST", "/api/aliases", { name: alias, world_id: beta.id });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("alias_taken");
  });

  test("the alias serves its world, which presents itself under the alias's hosts", async () => {
    const auth = await (await slack(alias, "auth.test", alphaToken)).json();
    expect(auth).toMatchObject({ ok: true, team: "Alpha" });
    expect(await uploadOrigin(alias, alphaToken)).toBe(worldOrigin(alias, "slack"));
    expect(await uploadOrigin(alpha.id, alphaToken)).toBe(worldOrigin(alias, "slack"));
    expect((await jiraState(alias)).status).toBe(200);
  });

  test("worlds list their aliases", async () => {
    expect((await api("GET", `/api/worlds/${alpha.id}`)).body.aliases).toEqual([alias]);
  });

  test("a world with an alias can't be archived", async () => {
    const archived = await api("POST", `/api/worlds/${alpha.id}/archive`);
    expect(archived.status).toBe(409);
    expect(archived.body.error.code).toBe("world_has_alias");
  });

  test("PATCH /api/aliases/{name} moves the alias to another world", async () => {
    const moved = await api("PATCH", `/api/aliases/${alias}`, { world_id: beta.id });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body.world_id).toBe(beta.id);
    expect(Object.keys(moved.body.services)).toEqual(["slack"]);
    expect(await (await slack(alias, "auth.test", betaToken)).json()).toMatchObject({
      team: "Beta",
    });
    expect(await uploadOrigin(alias, betaToken)).toBe(worldOrigin(alias, "slack"));
    expect((await (await slack(alias, "auth.test", alphaToken)).json()).ok).toBe(false);
    expect(await uploadOrigin(alpha.id, alphaToken)).toBe(worldOrigin(alpha.id, "slack"));
    expect((await jiraState(alias)).status).toBe(404);
  });

  test("GET /api/aliases/{name} returns the alias's history, newest first", async () => {
    const { body } = await api("GET", `/api/aliases/${alias}`);
    expect(body.changes).toMatchObject([
      { from_world_id: alpha.id, to_world_id: beta.id, changed_by: { type: "api_key" } },
      { from_world_id: null, to_world_id: alpha.id },
    ]);
  });

  test("an alias only moves to a world visible to the caller", async () => {
    const missing = await api("PATCH", `/api/aliases/${alias}`, { world_id: "world_0000000000" });
    expect(missing.status).toBe(404);
  });

  test("DELETE /api/aliases/{name} takes the alias's hosts offline and frees the name", async () => {
    expect((await api("DELETE", `/api/aliases/${alias}`)).status).toBe(204);
    expect((await slack(alias, "auth.test")).status).toBe(404);
    expect((await api("GET", `/api/aliases/${alias}`)).status).toBe(404);
    const listed = await api("GET", "/api/aliases");
    expect(listed.body.aliases.map((found: { name: string }) => found.name)).not.toContain(alias);
    expect((await api("POST", "/api/aliases", { name: alias, world_id: alpha.id })).status).toBe(
      201,
    );
    expect((await api("GET", `/api/aliases/${alias}`)).body.changes).toHaveLength(4);
    expect((await api("DELETE", `/api/aliases/${alias}`)).status).toBe(204);
  });
});
