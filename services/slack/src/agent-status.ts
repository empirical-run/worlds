import type { Entity, Store } from "@emulators/core";

const PROCESSING_LIFETIME_MS = 60 * 60 * 1000;

export type AgentSessionStatus = "processing" | "active";

type AgentStatusRecord = Entity & { channel_id: string; thread_ts: string; user_id: string };

function agentStatuses(store: Store) {
  return store.collection<AgentStatusRecord>("worlds.agent_statuses", ["channel_id"]);
}

export function setAgentStatus(
  store: Store,
  target: { channelId: string; threadTs: string; userId: string; status: AgentSessionStatus },
): void {
  const statuses = agentStatuses(store);
  for (const record of statuses.findBy("channel_id", target.channelId)) {
    if (record.thread_ts === target.threadTs) {
      statuses.delete(record.id);
    }
  }
  if (target.status === "processing") {
    statuses.insert({
      channel_id: target.channelId,
      thread_ts: target.threadTs,
      user_id: target.userId,
    });
  }
}

export function workingThreads(store: Store, channelId: string, now = Date.now()) {
  return agentStatuses(store)
    .findBy("channel_id", channelId)
    .filter((record) => now - Date.parse(record.created_at) < PROCESSING_LIFETIME_MS)
    .map((record) => ({
      thread_ts: record.thread_ts,
      user_id: record.user_id,
      since: record.created_at,
    }));
}
