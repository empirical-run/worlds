import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { api, sessionToken } from "../../../smoke/kit";

const keyTeam = "team_smoketest00000000000";
const otherTeam = "team_smokeother0000000000";
const strangerTeam = "team_smokestranger0000000";
const session = { auth: { session: sessionToken } };
const run = Date.now().toString(36);

const slack = { slack: { team: { name: "Teams", domain: "teams" } } };
let keyWorld: string;
let otherWorld: string;

beforeAll(async () => {
  const fromKey = await api("POST", "/api/worlds", { name: `key ${run}`, services: slack });
  expect(fromKey.status, JSON.stringify(fromKey.body)).toBe(201);
  keyWorld = fromKey.body.id;
  const fromSession = await api(
    "POST",
    "/api/worlds",
    { name: `other ${run}`, services: slack },
    { ...session, team: otherTeam },
  );
  expect(fromSession.status, JSON.stringify(fromSession.body)).toBe(201);
  expect(fromSession.body.team_id).toBe(otherTeam);
  otherWorld = fromSession.body.id;
});

afterAll(async () => {
  await api("POST", `/api/worlds/${keyWorld}/archive`);
  await api("POST", `/api/worlds/${otherWorld}/archive`, undefined, {
    ...session,
    team: otherTeam,
  });
});

describe("the team a request acts in", () => {
  test("an API key acts in its own team, with or without the header", async () => {
    const bare = await api("GET", "/api/worlds");
    const named = await api("GET", "/api/worlds", undefined, { team: keyTeam });
    for (const listed of [bare, named]) {
      expect(listed.status).toBe(200);
      expect(listed.body.worlds.every((world: any) => world.team_id === keyTeam)).toBe(true);
    }
  });

  test("an API key can't name another team", async () => {
    const listed = await api("GET", "/api/worlds", undefined, { team: otherTeam });
    expect(listed.status).toBe(404);
  });

  test("a session must send the header", async () => {
    const listed = await api("GET", "/api/worlds", undefined, session);
    expect(listed.status).toBe(400);
    expect(listed.body.error.message).toContain("x-team-id");
  });

  test("a session can't act in a team it isn't in", async () => {
    const listed = await api("GET", "/api/worlds", undefined, { ...session, team: strangerTeam });
    expect(listed.status).toBe(404);
  });

  test("a session sees only the named team's worlds", async () => {
    const listed = await api("GET", "/api/worlds", undefined, { ...session, team: otherTeam });
    expect(listed.status).toBe(200);
    const ids = listed.body.worlds.map((world: any) => world.id);
    expect(ids).toContain(otherWorld);
    expect(ids).not.toContain(keyWorld);
  });

  test("a world is only found in its own team", async () => {
    expect((await api("GET", `/api/worlds/${otherWorld}`)).status).toBe(404);
    const inOwnTeam = await api("GET", `/api/worlds/${otherWorld}`, undefined, {
      ...session,
      team: otherTeam,
    });
    expect(inOwnTeam.status).toBe(200);
    const inKeyTeam = await api("GET", `/api/worlds/${otherWorld}`, undefined, {
      ...session,
      team: keyTeam,
    });
    expect(inKeyTeam.status).toBe(404);
  });

  test("an alias can't point at another team's world", async () => {
    const created = await api("POST", "/api/aliases", {
      name: `cross${run}`,
      world_id: otherWorld,
    });
    expect(created.status).toBe(404);
  });

  test("/api/team is the request's team", async () => {
    const fromKey = await api("GET", "/api/team");
    expect(fromKey.status).toBe(200);
    expect(fromKey.body.id).toBe(keyTeam);
    const fromSession = await api("GET", "/api/team", undefined, { ...session, team: otherTeam });
    expect(fromSession.status).toBe(200);
    expect(fromSession.body.id).toBe(otherTeam);
    expect(fromSession.body.members.map((member: any) => member.email)).toContain(
      "smoke@example.test",
    );
  });

  test("listing teams needs no header", async () => {
    const listed = await api("GET", "/api/teams", undefined, session);
    expect(listed.status).toBe(200);
    expect(listed.body.teams.map((team: any) => team.id)).toEqual(
      expect.arrayContaining([keyTeam, otherTeam]),
    );
  });
});
