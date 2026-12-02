import type { ReactNode } from "react";

import type { User, WorldState } from "./api";

export type AgentStatus = WorldState["agent_statuses"][number];

export function workingByThread(statuses: AgentStatus[]): Map<string, AgentStatus> {
  return new Map(statuses.map((status) => [status.thread_ts, status]));
}

function agentName(status: AgentStatus, users: User[]): string {
  const user = users.find((candidate) => candidate.id === status.user_id);
  return user?.real_name || user?.name || status.user_id;
}

export function AgentWorking(props: { status: AgentStatus; users: User[]; avatar?: ReactNode }) {
  return (
    <div className={props.avatar ? "agent-working in-thread" : "agent-working"} role="status">
      {props.avatar}
      <span className="agent-working-text">{agentName(props.status, props.users)} is working…</span>
    </div>
  );
}
