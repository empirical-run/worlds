import type { AliasChange } from "makeworlds";

import { type WorldCard, WorldRef } from "./refs";

export type WorldCards = Map<string, WorldCard>;

export function ChangeSummary({ change, worlds }: { change: AliasChange; worlds: WorldCards }) {
  const { from_world_id: from, to_world_id: to } = change;
  if (from && to) {
    return (
      <>
        Moved from <WorldRef id={from} world={worlds.get(from)} /> to{" "}
        <WorldRef id={to} world={worlds.get(to)} />
      </>
    );
  }
  if (to) {
    return (
      <>
        Created on <WorldRef id={to} world={worlds.get(to)} />
      </>
    );
  }
  return from ? (
    <>
      Deleted from <WorldRef id={from} world={worlds.get(from)} />
    </>
  ) : null;
}

export function actorLabel(actor: AliasChange["changed_by"]): string {
  if (!actor) {
    return "Removed user or key";
  }
  return actor.type === "api_key" ? `${actor.name} (API key)` : actor.name;
}

export const timeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});
