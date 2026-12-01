import { beforeAll, describe, expect, test } from "vitest";

import { api, joinerToken, sessionToken } from "../../../smoke/kit";

const owner = { auth: { session: sessionToken } };
const joiner = { auth: { session: joinerToken } };
const otherTeam = "team_smokeother0000000000";
const run = Date.now().toString(36);

let team: string;

beforeAll(async () => {
  const created = await api("POST", "/api/teams", { name: `Invites ${run}` }, owner);
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  team = created.body.id;
});

async function newInvite() {
  const created = await api("POST", "/api/team/invites", undefined, { ...owner, team });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  return created.body;
}

describe("invites", () => {
  test("only a signed-in owner creates them", async () => {
    expect((await api("POST", "/api/team/invites")).status).toBe(403);
    const asMember = await api("POST", "/api/team/invites", undefined, {
      ...owner,
      team: otherTeam,
    });
    expect(asMember.status).toBe(403);
    const invite = await newInvite();
    expect(invite.team_id).toBe(team);
    expect(invite.url).toMatch(/\/invite\/wi_[0-9A-Za-z]{40}$/);
    expect(invite.url.endsWith(invite.token)).toBe(true);
  });

  test("opening a link shows the team, accepting joins it as a member", async () => {
    const { token } = await newInvite();
    const before = await api("GET", `/api/invites/${token}`, undefined, joiner);
    expect(before.status).toBe(200);
    expect(before.body.team).toEqual({ id: team, name: `Invites ${run}` });
    expect(before.body.member).toBe(false);

    const accepted = await api("POST", `/api/invites/${token}/accept`, undefined, joiner);
    expect(accepted.status).toBe(200);
    expect(accepted.body).toMatchObject({ id: team, role: "member" });

    const after = await api("GET", `/api/invites/${token}`, undefined, joiner);
    expect(after.body.member).toBe(true);
    const members = await api("GET", "/api/team", undefined, { ...owner, team });
    expect(members.body.members.map((member: any) => member.email)).toContain(
      "joiner@example.test",
    );
    const inTeam = await api("GET", "/api/worlds", undefined, { ...joiner, team });
    expect(inTeam.status).toBe(200);
  });

  test("accepting again keeps the owner an owner", async () => {
    const { token } = await newInvite();
    const accepted = await api("POST", `/api/invites/${token}/accept`, undefined, owner);
    expect(accepted.status).toBe(200);
    expect(accepted.body.role).toBe("owner");
  });

  test("a revoked link stops working", async () => {
    const invite = await newInvite();
    const listed = await api("GET", "/api/team/invites", undefined, { ...owner, team });
    expect(listed.body.invites.map((open: any) => open.id)).toContain(invite.id);
    const revoked = await api("DELETE", `/api/team/invites/${invite.id}`, undefined, {
      ...owner,
      team,
    });
    expect(revoked.status).toBe(204);
    expect((await api("GET", `/api/invites/${invite.token}`, undefined, joiner)).status).toBe(404);
    const accepted = await api("POST", `/api/invites/${invite.token}/accept`, undefined, joiner);
    expect(accepted.status).toBe(404);
    const relisted = await api("GET", "/api/team/invites", undefined, { ...owner, team });
    expect(relisted.body.invites.map((open: any) => open.id)).not.toContain(invite.id);
  });

  test("API keys can't open links, and unknown links are 404", async () => {
    const { token } = await newInvite();
    expect((await api("GET", `/api/invites/${token}`)).status).toBe(403);
    expect((await api("GET", "/api/invites/wi_nope", undefined, joiner)).status).toBe(404);
  });
});
