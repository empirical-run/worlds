import assert from "node:assert/strict";

const apiUrl = process.env.WORLDS_API_URL ?? "http://localhost:8791";
const worldsPort = process.env.WORLDS_PORT ?? "8787";
const apiKey = process.env.WORLDS_API_KEY ?? "wk_live_smoke0smoke0smoke0smoke0smoke0smoke00";
const run = Date.now().toString(36);
const alias = `smoke${run}`;
const host = (label, service) => `http://${label}-${service}.localhost:${worldsPort}`;
const label = (worldId) => worldId.slice("world_".length);

async function api(method, path, body) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

async function createWorld(name, specs) {
  const created = await api("POST", "/api/worlds", { name, ...specs });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  return created.body;
}

function slackSpec(team, token) {
  return {
    team: { name: team, domain: team.toLowerCase() },
    users: [{ name: "alice", real_name: "Alice Tester", email: "alice@smoke.test", token }],
    channels: [{ name: "general", members: ["alice"] }],
  };
}

async function authTest(origin, token) {
  const response = await fetch(`${origin}/api/auth.test`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  });
  return response.json();
}

async function uploadOrigin(origin, token) {
  const response = await fetch(`${origin}/api/files.getUploadURLExternal`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: new URLSearchParams({ filename: "smoke.txt", length: "5" }),
  });
  const body = await response.json();
  assert.equal(body.ok, true, JSON.stringify(body));
  return new URL(body.upload_url).origin;
}

async function check(name, test) {
  await test();
  console.log(`ok  ${name}`);
}

const alphaToken = `xoxp-alias-alpha-${run}`;
const betaToken = `xoxp-alias-beta-${run}`;
const alpha = await createWorld("Alias smoke alpha", {
  slack: slackSpec("Alpha", alphaToken),
  jira: {
    site: { name: "alpha" },
    users: [{ name: "alice", display_name: "Alice", email: "alice@smoke.test" }],
    projects: [{ key: "ALP", name: "Alpha" }],
  },
});
const beta = await createWorld("Alias smoke beta", { slack: slackSpec("Beta", betaToken) });

await check("alias names are validated", async () => {
  for (const name of ["Preview", "p", "pre-view", "abcdefghij", "9lives"]) {
    const response = await api("POST", "/api/aliases", { name, world_id: alpha.id });
    assert.equal(response.status, 400, name);
  }
});

await check("create an alias", async () => {
  const created = await api("POST", "/api/aliases", { name: alias, world_id: alpha.id });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.world_id, alpha.id);
  assert.equal(created.body.slack.api_url, `https://${alias}-slack.makeworlds.dev/api/`);
  assert.equal(created.body.jira.site_url, `https://${alias}-jira.makeworlds.dev`);
  assert.deepEqual(
    created.body.services.map((service) => service.name),
    ["slack", "jira"],
  );
});

await check("names are unique", async () => {
  const again = await api("POST", "/api/aliases", { name: alias, world_id: beta.id });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, "alias_taken");
});

await check("the alias serves its world, under the alias's hosts", async () => {
  const viaAlias = await authTest(host(alias, "slack"), alphaToken);
  assert.equal(viaAlias.ok, true, JSON.stringify(viaAlias));
  assert.equal(viaAlias.team, "Alpha");
  assert.equal(await uploadOrigin(host(alias, "slack"), alphaToken), host(alias, "slack"));
  assert.equal(
    await uploadOrigin(host(label(alpha.id), "slack"), alphaToken),
    host(alias, "slack"),
  );
  const jira = await fetch(`${host(alias, "jira")}/_worlds/jira/state`, {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  assert.equal(jira.status, 200);
});

await check("worlds list their aliases", async () => {
  const world = await api("GET", `/api/worlds/${alpha.id}`);
  assert.deepEqual(world.body.aliases, [alias]);
});

await check("a world with an alias can't be archived", async () => {
  const archived = await api("POST", `/api/worlds/${alpha.id}/archive`);
  assert.equal(archived.status, 409);
  assert.equal(archived.body.error.code, "world_has_alias");
});

await check("move the alias", async () => {
  const moved = await api("PATCH", `/api/aliases/${alias}`, { world_id: beta.id });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal(moved.body.world_id, beta.id);
  assert.equal(moved.body.jira, null);
  const viaAlias = await authTest(host(alias, "slack"), betaToken);
  assert.equal(viaAlias.team, "Beta");
  assert.equal(await uploadOrigin(host(alias, "slack"), betaToken), host(alias, "slack"));
  const oldToken = await authTest(host(alias, "slack"), alphaToken);
  assert.equal(oldToken.ok, false);
  assert.equal(
    await uploadOrigin(host(label(alpha.id), "slack"), alphaToken),
    host(label(alpha.id), "slack"),
  );
  const jira = await fetch(`${host(alias, "jira")}/_worlds/jira/state`, {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  assert.equal(jira.status, 404);
});

await check("the alias keeps its history", async () => {
  const detail = await api("GET", `/api/aliases/${alias}`);
  assert.equal(detail.status, 200);
  const [moved, created] = detail.body.changes;
  assert.equal(detail.body.changes.length, 2);
  assert.equal(moved.from_world_id, alpha.id);
  assert.equal(moved.to_world_id, beta.id);
  assert.equal(created.from_world_id, null);
  assert.equal(created.to_world_id, alpha.id);
  assert.equal(moved.changed_by.type, "api_key");
});

await check("only worlds in the alias's team", async () => {
  const missing = await api("PATCH", `/api/aliases/${alias}`, { world_id: "world_0000000000" });
  assert.equal(missing.status, 404);
});

await check("delete the alias", async () => {
  const deleted = await api("DELETE", `/api/aliases/${alias}`);
  assert.equal(deleted.status, 204);
  const gone = await fetch(`${host(alias, "slack")}/api/auth.test`, { method: "POST" });
  assert.equal(gone.status, 404);
  assert.equal((await api("GET", `/api/aliases/${alias}`)).status, 404);
  const listed = await api("GET", "/api/aliases");
  assert.ok(!listed.body.aliases.some((found) => found.name === alias));
  const recreated = await api("POST", "/api/aliases", { name: alias, world_id: alpha.id });
  assert.equal(recreated.status, 201);
  const history = await api("GET", `/api/aliases/${alias}`);
  assert.equal(history.body.changes.length, 4);
  assert.equal((await api("DELETE", `/api/aliases/${alias}`)).status, 204);
});

await check("archive the worlds", async () => {
  assert.equal((await api("POST", `/api/worlds/${alpha.id}/archive`)).status, 204);
  assert.equal((await api("POST", `/api/worlds/${beta.id}/archive`)).status, 204);
});

console.log("alias smoke passed");
