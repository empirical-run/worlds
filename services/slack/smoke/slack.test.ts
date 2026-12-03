import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";

import { WebClient } from "@slack/web-api";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { api, apiKey, receiver, sleep, waitFor, worldOrigin } from "../../../smoke/kit";

const redirectUri = "http://localhost:8788/oauth/callback";
const manifest = {
  display_information: { name: "Smoke" },
  features: { bot_user: { display_name: "smoke" } },
  oauth_config: {
    redirect_urls: [redirectUri],
    scopes: { bot: ["app_mentions:read", "chat:write", "channels:history", "files:read"] },
  },
  settings: {
    event_subscriptions: {
      request_url: "http://localhost:8788/slack/events",
      bot_events: ["app_mention"],
    },
  },
};
const run = Date.now();
const credentials = {
  client_id: `smoke-${run}`,
  client_secret: "smoke-client-secret",
  signing_secret: "smoke-signing-secret",
};
const clientId = credentials.client_id;
const clientSecret = credentials.client_secret;
const signingSecret = credentials.signing_secret;
const userToken = `xoxp-smoke-alice-${run}`;
const pinnedBotToken = `xoxb-smoke-pinned-${run}`;
const spec = {
  team: { name: "Smoke", domain: "smoke" },
  users: [
    { name: "alice", full_name: "Alice Tester", email: "alice@smoke.test", token: userToken },
    { name: "bob", full_name: "Bob Tester", email: "bob@smoke.test" },
  ],
  channels: [
    {
      name: "general",
      members: ["alice", "bob"],
      messages: [
        {
          user: "bob",
          text: "hello from the spec",
          replies: [{ user: "alice", text: "a seeded reply" }],
        },
      ],
    },
  ],
  apps: [
    { app_id: "A0SMOKE00001", manifest, credentials },
    {
      manifest: {
        display_information: { name: "Pinned" },
        oauth_config: { scopes: { bot: ["chat:write", "channels:read"] } },
      },
      credentials: { client_id: `pinned-${run}` },
      install: {
        installer: "alice",
        bot_user_id: "U0PINNED0001",
        bot_token: pinnedBotToken,
        channels: ["general"],
      },
    },
    {
      manifest: {
        display_information: { name: "Wildcard" },
        oauth_config: {
          redirect_urls: ["https://*-dashboard.example.com/api/slack/oauth/callback"],
        },
      },
      credentials: { client_id: `wildcard-${run}` },
    },
  ],
};

type Delivery = {
  valid: boolean;
  type: string | undefined;
  text: string;
  eventId: string | undefined;
  retryNum: string | string[] | undefined;
  retryReason: string | string[] | undefined;
  fileIds: string[];
};

const events: Delivery[] = [];
let eventsReceiver: { close: () => Promise<void> } | undefined;
let worldId = "";
let world: any;
let createdStatus = 0;
let base = "";
let slackApiUrl = "";
let human: WebClient;
let access: any;
let bot: WebClient;
let channelId = "";
let mentionTs = "";
let fileId = "";
let fileInfo: any;
let screenshot: Buffer;

function verified(headers: IncomingHttpHeaders, body: string): boolean {
  const expected = `v0=${createHmac("sha256", signingSecret)
    .update(`v0:${String(headers["x-slack-request-timestamp"])}:${body}`)
    .digest("hex")}`;
  const actual = String(headers["x-slack-signature"] ?? "");
  return (
    actual.length === expected.length && timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  );
}

function mentionAttempts(text: string): Delivery[] {
  return events.filter((event) => event.type === "app_mention" && event.text.includes(text));
}

function control(path: string, body: unknown) {
  return fetch(`${base}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function install() {
  const authorize = await fetch(
    `${base}/oauth/v2/authorize?client_id=${clientId}&scope=app_mentions:read,chat:write&redirect_uri=${encodeURIComponent(redirectUri)}&state=smoke`,
  );
  const html = await authorize.text();
  const userId = html.match(/name="user_id"[^>]*value="([^"]+)"/)?.[1] ?? "";
  const callback = await fetch(`${base}/oauth/v2/authorize/callback`, {
    method: "POST",
    redirect: "manual",
    body: new URLSearchParams({
      user_id: userId,
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "app_mentions:read,chat:write",
      state: "smoke",
    }),
  });
  const code = new URL(callback.headers.get("location") ?? "").searchParams.get("code") ?? "";
  return new WebClient(undefined, { slackApiUrl }).oauth.v2.access({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
  });
}

function authorizeWith(uri: string): Promise<number> {
  const wildcardClient = world.services.slack.spec.apps[2].credentials.client_id;
  return fetch(
    `${base}/oauth/v2/authorize?client_id=${wildcardClient}&scope=chat:write&redirect_uri=${encodeURIComponent(uri)}`,
  ).then((response) => response.status);
}

beforeAll(async () => {
  eventsReceiver = receiver(8788, async (request, response) => {
    const payload = JSON.parse(request.body || "{}");
    const retryNum = request.headers["x-slack-retry-num"];
    const text: string = payload.event?.text ?? "";
    events.push({
      valid: verified(request.headers, request.body),
      type: payload.event?.type,
      text,
      eventId: payload.event_id,
      retryNum,
      retryReason: request.headers["x-slack-retry-reason"],
      fileIds: payload.event?.files?.map((file: { id: string }) => file.id) ?? [],
    });
    if (!retryNum && text.includes("fail once")) {
      response.statusCode = 500;
      response.end("fail");
      return;
    }
    if (!retryNum && text.includes("stall once")) {
      await sleep(3500);
    }
    response.end("ok");
  });
  const created = await api("POST", "/api/worlds", { name: "Smoke", services: { slack: spec } });
  createdStatus = created.status;
  world = created.body;
  worldId = world?.id ?? "";
  base = worldOrigin(worldId, "slack");
  slackApiUrl = `${base}/api/`;
  human = new WebClient(userToken, { slackApiUrl });
});

afterAll(async () => {
  if (worldId) {
    await api("POST", `/api/worlds/${worldId}/archive`);
  }
  await eventsReceiver?.close();
});

describe("slack", () => {
  test("a spec that names an unknown user is refused", async () => {
    const invalid = await api("POST", "/api/worlds", {
      name: "Invalid",
      services: { slack: { ...spec, channels: [{ name: "general", members: ["nobody"] }] } },
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.message).toContain("unknown user nobody");
  });

  test("a Slack spec without a team is refused", async () => {
    const noTeam = await api("POST", "/api/worlds", {
      name: "No team",
      services: { slack: { ...spec, team: undefined } },
    });
    expect(noTeam.status).toBe(400);
    expect(noTeam.body.error.message).toMatch(/^services\.slack\.team/);
  });

  test("a spec that pins one app id twice is refused", async () => {
    const twice = await api("POST", "/api/worlds", {
      name: "Twice",
      services: {
        slack: { ...spec, apps: [spec.apps[0], { ...spec.apps[1], app_id: "A0SMOKE00001" }] },
      },
    });
    expect(twice.status).toBe(400);
    expect(twice.body.error.message).toContain("duplicate app_id A0SMOKE00001");
  });

  test("a world without a name is refused", async () => {
    expect((await api("POST", "/api/worlds", { services: { slack: spec } })).status).toBe(400);
  });

  test("a world without any service spec is refused", async () => {
    expect((await api("POST", "/api/worlds", { name: "Nothing" })).status).toBe(400);
    expect((await api("POST", "/api/worlds", { name: "Nothing", services: {} })).status).toBe(400);
  });

  test("POST /api/worlds seeds the world from its spec, with a generated team id", () => {
    expect(createdStatus, JSON.stringify(world)).toBe(201);
    expect(world.services.slack.spec.team.id).toMatch(/^T[0-9A-Z]{10}$/);
  });

  test("GET /api/worlds/{id}/spec returns the effective spec", async () => {
    const exported = (await api("GET", `/api/worlds/${worldId}/spec`)).body;
    expect(exported.services.slack.team.id).toBe(world.services.slack.spec.team.id);
    expect(exported.services.slack.apps[0].credentials.client_id).toBe(clientId);
    expect(exported.services.slack.users[0].token).toBe(userToken);
  });

  test("control routes refuse requests without the team's key, in the API's error shape", async () => {
    const anonymous = await fetch(`${base}/_worlds/slack/state`);
    expect(anonymous.status).toBe(401);
    expect((await anonymous.json()).error?.code).toBe("unauthorized");
  });

  test("the team's API key opens the world's control routes", async () => {
    const state = await fetch(`${base}/_worlds/slack/state`, {
      headers: { authorization: `Bearer ${apiKey}` },
    });
    expect(state.status).toBe(200);
  });

  test("POST /_worlds/slack/tokens takes a user's name", async () => {
    const minted = await (await control("/_worlds/slack/tokens", { user: "alice" })).json();
    expect(minted.token).toBe(userToken);
  });

  test("act refuses methods outside its list", async () => {
    const refused = await control("/_worlds/slack/act", { user: "alice", method: "chat.delete" });
    expect(refused.status).toBe(400);
    expect((await refused.json()).error.code).toBe("invalid_request");
  });

  test("act refuses an unknown user", async () => {
    const unknownActor = await control("/_worlds/slack/act", {
      user: "nobody",
      method: "chat.postMessage",
      args: { channel: "general", text: "hi" },
    });
    expect(unknownActor.status).toBe(400);
    expect((await unknownActor.json()).error.code).toBe("user_not_found");
  });

  test("act reads a channel's history and a thread as a user", async () => {
    const general = world.services.slack.spec.channels.find(
      (channel: { name: string }) => channel.name === "general",
    );
    const history = await (
      await control("/_worlds/slack/act", {
        user: "alice",
        method: "conversations.history",
        args: { channel: general.id },
      })
    ).json();
    const seeded = history.messages.find(
      (message: { text: string }) => message.text === "hello from the spec",
    );
    expect(seeded, JSON.stringify(history)).toBeDefined();
    const thread = await (
      await control("/_worlds/slack/act", {
        user: "alice",
        method: "conversations.replies",
        args: { channel: general.id, ts: seeded.ts },
      })
    ).json();
    expect(thread.ok, JSON.stringify(thread)).toBe(true);
    expect(thread.messages.map((message: { text: string }) => message.text)).toEqual([
      "hello from the spec",
      "a seeded reply",
    ]);
  });

  test("an unknown world answers world_not_found", async () => {
    const missing = await fetch(`${worldOrigin("world_doesnotexist0", "slack")}/api/auth.test`, {
      method: "POST",
    });
    expect(missing.status).toBe(404);
  });

  test("a pinned user token acts as that user", async () => {
    expect((await human.auth.test()).user).toBe("alice");
  });

  test("seeded messages and replies are in the channel", async () => {
    const general = world.services.slack.spec.channels.find(
      (channel: { name: string }) => channel.name === "general",
    );
    const history = await human.conversations.history({ channel: general.id });
    const seeded = history.messages?.find((message) => message.text === "hello from the spec");
    expect(seeded?.reply_count).toBe(1);
  });

  test("a preinstalled app uses its pinned bot user and token", async () => {
    const pinnedAuth = await new WebClient(pinnedBotToken, { slackApiUrl }).auth.test();
    expect(pinnedAuth).toMatchObject({ ok: true, user_id: "U0PINNED0001" });
  });

  test("the preinstalled bot is in its channels", async () => {
    const general = world.services.slack.spec.channels.find(
      (channel: { name: string }) => channel.name === "general",
    );
    const members = await human.conversations.members({ channel: general.id });
    expect(members.members).toContain("U0PINNED0001");
  });

  test("apps come only from the world's spec", async () => {
    const config = new WebClient(apiKey, { slackApiUrl });
    const restricted = await config
      .apiCall("apps.manifest.create", { manifest: JSON.stringify(manifest) })
      .catch((error) => error.data);
    expect(restricted.error).toBe("restricted_action");
  });

  test("apps.manifest.export returns the manifest", async () => {
    const config = new WebClient(apiKey, { slackApiUrl });
    const exportedManifest: any = await config.apiCall("apps.manifest.export", {
      app_id: world.services.slack.spec.apps[0].app_id,
    });
    expect(exportedManifest.manifest.display_information.name).toBe("Smoke");
  });

  test("OAuth install returns a bot token for the world's team", async () => {
    access = await install();
    expect(access.ok).toBe(true);
    expect(access.access_token).toMatch(/^xoxb-/);
    expect(access.team.id).toBe(world.services.slack.spec.team.id);
    expect(access.app_id).toBe("A0SMOKE00001");
    bot = new WebClient(access.access_token, { slackApiUrl });
  });

  test("installing an installed app again returns the same bot token, like Slack", async () => {
    const again = await install();
    expect(again.access_token).toBe(access.access_token);
    expect(again.bot_user_id).toBe(access.bot_user_id);
  });

  test("redirect_urls accept a * host wildcard and sub-paths, like Slack's matching", async () => {
    expect(
      await authorizeWith("https://feat-x-dashboard.example.com/api/slack/oauth/callback"),
    ).toBe(200);
    expect(
      await authorizeWith("https://feat-x-dashboard.example.com/api/slack/oauth/callback/next"),
    ).toBe(200);
  });

  test("redirect URIs outside the manifest are refused", async () => {
    expect(await authorizeWith("https://evil.example.com/api/slack/oauth/callback")).toBe(400);
    expect(
      await authorizeWith("http://feat-x-dashboard.example.com/api/slack/oauth/callback"),
    ).toBe(400);
  });

  test("bot reply lands in the thread", async () => {
    const created = await human.conversations.create({ name: `smoke-${Date.now()}` });
    channelId = created.channel?.id ?? "";
    await bot.conversations.join({ channel: channelId });
    const mention = await human.chat.postMessage({
      channel: channelId,
      text: `<@${access.bot_user_id}> run the login tests`,
    });
    mentionTs = mention.ts ?? "";
    await bot.chat.postMessage({ channel: channelId, thread_ts: mentionTs, text: "On it" });
    const thread = await bot.conversations.replies({ channel: channelId, ts: mentionTs });
    expect(thread.messages?.at(-1)?.text).toBe("On it");
  });

  test("state shows a message's blocks and its colored attachments", async () => {
    const posted = await bot.chat.postMessage({
      channel: channelId,
      thread_ts: mentionTs,
      text: "Run finished",
      blocks: [
        { type: "section", text: { type: "mrkdwn", text: "Run *finished*" } },
        {
          type: "context",
          elements: [{ type: "mrkdwn", text: "<https://example.com/sessions/1|session #1>" }],
        },
      ],
      attachments: [
        {
          color: "#e01e5a",
          blocks: [
            {
              type: "section",
              text: { type: "mrkdwn", text: "<https://example.com/r/1|Open report>" },
            },
          ],
        },
      ],
    });
    const state = await (
      await fetch(`${base}/_worlds/slack/state?channel=${channelId}`, {
        headers: { authorization: `Bearer ${apiKey}` },
      })
    ).json();
    const shown = state.messages.find((message: { ts: string }) => message.ts === posted.ts);
    expect(shown.blocks).toEqual([
      { type: "section", text: "Run *finished*", fields: [] },
      { type: "context", elements: ["<https://example.com/sessions/1|session #1>"] },
    ]);
    expect(shown.attachments).toEqual([
      {
        color: "#e01e5a",
        blocks: [{ type: "section", text: "<https://example.com/r/1|Open report>", fields: [] }],
      },
    ]);
  });

  test("agents.sessions.setStatus shows the thread as working until the app sets active", async () => {
    const agentStatuses = async () =>
      (
        await (
          await fetch(`${base}/_worlds/slack/state?channel=${channelId}`, {
            headers: { authorization: `Bearer ${apiKey}` },
          })
        ).json()
      ).agent_statuses;
    const setStatus = (status: string) =>
      bot.apiCall("agents.sessions.setStatus", {
        channel_id: channelId,
        thread_ts: mentionTs,
        status,
      });

    expect((await setStatus("processing")).ok).toBe(true);
    expect(await agentStatuses()).toEqual([
      { thread_ts: mentionTs, user_id: access.bot_user_id, since: expect.any(String) },
    ]);
    expect((await setStatus("active")).ok).toBe(true);
    expect(await agentStatuses()).toEqual([]);
  });

  test("unknown methods answer 200 unknown_method like Slack", async () => {
    const unknown = await fetch(`${slackApiUrl}chat.doesNotExist`, {
      method: "POST",
      headers: { authorization: `Bearer ${access.access_token}` },
    });
    expect(unknown.status).toBe(200);
    expect((await unknown.json()).error).toBe("unknown_method");
  });

  test("app_mention event is delivered", async () => {
    const appMention = await waitFor(() => mentionAttempts("run the login tests")[0]);
    expect(appMention).toBeDefined();
  });

  test("a 500 is retried with X-Slack-Retry-Num 1, reason http_error, same event_id", async () => {
    await human.chat.postMessage({
      channel: channelId,
      text: `<@${access.bot_user_id}> fail once`,
    });
    const failed = await waitFor(
      () => mentionAttempts("fail once").length >= 2 && mentionAttempts("fail once"),
    );
    expect(failed).toBeDefined();
    expect(failed?.[1]).toMatchObject({
      retryNum: "1",
      retryReason: "http_error",
      eventId: failed?.[0]?.eventId,
    });
  });

  test("chat.postMessage returns without waiting for the event receiver", async () => {
    const started = Date.now();
    await human.chat.postMessage({
      channel: channelId,
      text: `<@${access.bot_user_id}> stall once`,
    });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  test("a receiver slower than 3s is retried with reason http_timeout", async () => {
    const stalled = await waitFor(
      () => mentionAttempts("stall once").length >= 2 && mentionAttempts("stall once"),
    );
    expect(stalled).toBeDefined();
    expect(stalled?.[1]).toMatchObject({ retryNum: "1", retryReason: "http_timeout" });
  });

  test("a file shared with an @mention sends app_mention with the file", async () => {
    screenshot = randomBytes(3_000_000);
    const target = await human.files.getUploadURLExternal({
      filename: "screenshot.png",
      length: screenshot.length,
    });
    fileId = target.file_id ?? "";
    await fetch(target.upload_url ?? "", { method: "POST", body: new Uint8Array(screenshot) });
    await human.files.completeUploadExternal({
      files: [{ id: fileId, title: "screenshot" }],
      channel_id: channelId,
      initial_comment: `<@${access.bot_user_id}> what broke in this screenshot`,
    });
    const fileMention = await waitFor(() => mentionAttempts("what broke in this screenshot")[0]);
    expect(fileMention?.fileIds).toContain(fileId);
  });

  test("image files report thumbnails", async () => {
    fileInfo = await bot.files.info({ file: fileId });
    expect(fileInfo.file.thumb_360).toBeTruthy();
  });

  test("the bot downloads the file's bytes over url_private_download", async () => {
    const download = await fetch(fileInfo.file.url_private_download, {
      headers: { authorization: `Bearer ${access.access_token}` },
    });
    expect(Buffer.from(await download.arrayBuffer()).equals(screenshot)).toBe(true);
  });

  test("a 200 is not retried", async () => {
    await sleep(1000);
    expect(mentionAttempts("run the login tests")).toHaveLength(1);
  });

  test("every event carries a valid Slack signature", () => {
    expect(events.filter((event) => !event.valid)).toEqual([]);
  });

  test("POST /api/worlds/{id}/archive takes the world offline", async () => {
    const archived = await api("POST", `/api/worlds/${worldId}/archive`);
    const gone = await fetch(`${slackApiUrl}auth.test`, {
      method: "POST",
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(archived.status).toBe(204);
    expect(gone.status).toBe(404);
    worldId = "";
  });
});
