import type { createServer } from "@emulators/core";
import { getSlackStore } from "@emulators/slack";

import { setAgentStatus, type AgentSessionStatus } from "./agent-status";

type SlackServer = ReturnType<typeof createServer>;

const AGENT_SESSION_STATUSES = new Set<unknown>([
  "processing",
  "active",
] satisfies AgentSessionStatus[]);

function isAgentSessionStatus(value: unknown): value is AgentSessionStatus {
  return AGENT_SESSION_STATUSES.has(value);
}

async function slackArgs(request: Request): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return (await request.json()) as Record<string, unknown>;
  }
  return Object.fromEntries(new URLSearchParams(await request.text()));
}

export function registerSlackExtensions({ app, store }: SlackServer): void {
  app.post("/api/agents.sessions.setStatus", async (c) => {
    const authUser = c.get("authUser");
    if (!authUser) {
      return c.json({ ok: false, error: "not_authed" });
    }
    const args = await slackArgs(c.req.raw);
    if (typeof args.channel_id !== "string" || typeof args.thread_ts !== "string") {
      return c.json({ ok: false, error: "invalid_arguments" });
    }
    if (!isAgentSessionStatus(args.status)) {
      return c.json({ ok: false, error: "invalid_status" });
    }
    const users = getSlackStore(store).users;
    const user =
      users.findOneBy("user_id", authUser.login) ?? users.findOneBy("name", authUser.login);
    setAgentStatus(store, {
      channelId: args.channel_id,
      threadTs: args.thread_ts,
      userId: user?.user_id ?? authUser.login,
      status: args.status,
    });
    return c.json({ ok: true });
  });

  app.notFound((c) =>
    c.req.path.startsWith("/api/")
      ? c.json({ ok: false, error: "unknown_method" })
      : c.json(
          { message: "Not Found", documentation_url: "https://github.com/empirical-run/worlds" },
          404,
        ),
  );
}
