import { beforeAll, describe, expect, test } from "vitest";

import { api, joinerToken, sessionToken } from "../../../smoke/kit";

const owner = { auth: { session: sessionToken } };
const joiner = { auth: { session: joinerToken } };
const ownerId = "user_smoketest00000000000";
const joinerId = "user_smokejoiner000000000";
const run = Date.now().toString(36);

let team: string;

beforeAll(async () => {
  const created = await api("POST", "/api/teams", { name: `Members ${run}` }, owner);
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  team = created.body.id;
});

async function join() {
  const invite = await api("POST", "/api/team/invites", undefined, { ...owner, team });
  const accepted = await api("POST", `/api/invites/${invite.body.token}/accept`, undefined, joiner);
  expect(accepted.status).toBe(200);
}

function remove(userId: string, as: typeof owner) {
  return api("DELETE", `/api/team/members/${userId}`, undefined, { ...as, team });
}

describe("removing members", () => {
  test("a member can't remove someone else, and API keys can't remove anyone", async () => {
    await join();
    expect((await remove(ownerId, joiner)).status).toBe(403);
    expect((await api("DELETE", `/api/team/members/${joinerId}`)).status).toBe(403);
  });

  test("the last owner can't leave", async () => {
    const left = await remove(ownerId, owner);
    expect(left.status).toBe(409);
    expect(left.body.error.code).toBe("last_owner");
  });

  test("an owner removes a member, who loses access", async () => {
    await join();
    expect((await remove(joinerId, owner)).status).toBe(204);
    expect((await api("GET", "/api/worlds", undefined, { ...joiner, team })).status).toBe(404);
    expect((await remove(joinerId, owner)).status).toBe(404);
  });

  test("a member leaves", async () => {
    await join();
    expect((await remove(joinerId, joiner)).status).toBe(204);
    const teams = await api("GET", "/api/teams", undefined, joiner);
    expect(teams.body.teams.map((listed: any) => listed.id)).not.toContain(team);
  });
});
