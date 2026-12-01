import type { World } from "makeworlds";
import { useId } from "react";

import { useTeamPath } from "../teams";
import { dateFormat } from "./forms";

export type WorldCard = Pick<World, "id" | "name" | "aliases" | "services" | "created_at">;

export function worldCard({ id, name, aliases, services, created_at }: World): WorldCard {
  return { id, name, aliases, services, created_at };
}

export function WorldRef({ id, world }: { id: string; world?: WorldCard }) {
  const cardId = useId();
  const path = useTeamPath();
  if (!world) {
    return (
      <code className="world-id archived" title="Archived">
        {id}
      </code>
    );
  }
  return (
    <span className="world-ref">
      <a className="world-id" href={path(`/worlds/${id}`)} aria-describedby={cardId}>
        {id}
      </a>
      <span className="hover-card" id={cardId} role="tooltip">
        <strong className="hover-card-title">{world.name}</strong>
        <dl>
          <dt>Services</dt>
          <dd>{serviceTitles(world) || "None"}</dd>
          <dt>Aliases</dt>
          <dd>
            {world.aliases.length
              ? world.aliases.map((alias) => <AliasTag key={alias} name={alias} link={false} />)
              : "None"}
          </dd>
          <dt>Created</dt>
          <dd>{dateFormat.format(new Date(world.created_at))}</dd>
        </dl>
      </span>
    </span>
  );
}

export function AliasTag({ name, link = true }: { name: string; link?: boolean }) {
  const path = useTeamPath();
  return link ? (
    <a className="alias-tag" href={path(`/aliases/${name}`)} title={`Alias ${name}`}>
      {name}
    </a>
  ) : (
    <span className="alias-tag" title={`Alias ${name}`}>
      {name}
    </span>
  );
}

export function serviceTitles(world: Pick<World, "services">): string {
  return Object.values(world.services)
    .map((service) => service.title)
    .join(", ");
}

export function WorldSelect({
  id,
  worlds,
  defaultValue,
}: {
  id: string;
  worlds: Pick<World, "id" | "name">[];
  defaultValue?: string;
}) {
  return (
    <select className="input select" id={id} name="worldId" required defaultValue={defaultValue}>
      {worlds.map((world) => (
        <option key={world.id} value={world.id}>
          {world.id} · {world.name}
        </option>
      ))}
    </select>
  );
}
