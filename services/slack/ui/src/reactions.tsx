import { useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";

import type { Message, User } from "./api";
import { Emoji } from "./emoji";

type Reaction = Message["reactions"][number];

type Anchor = { left: number; top: number };

const TOOLTIP_HALF_WIDTH = 118;

export function joinNames(names: string[]): string {
  if (names.length <= 1) {
    return names.join("");
  }
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function reactorNames(reaction: Reaction, users: User[], actorId: string | null): string[] {
  const named = reaction.users.map((id) => {
    if (id === actorId) {
      return "You";
    }
    const user = users.find((candidate) => candidate.id === id);
    return user?.full_name || user?.name || id;
  });
  const you = named.filter((name) => name === "You");
  return [...you, ...named.filter((name) => name !== "You")];
}

function ReactionPill(props: { reaction: Reaction; users: User[]; actorId: string | null }) {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const mine = props.actorId !== null && props.reaction.users.includes(props.actorId);

  function show(event: MouseEvent<HTMLSpanElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const center = rect.left + rect.width / 2;
    const left = Math.min(
      Math.max(center, TOOLTIP_HALF_WIDTH),
      window.innerWidth - TOOLTIP_HALF_WIDTH,
    );
    setAnchor({ left, top: rect.top });
  }

  return (
    <span
      className={mine ? "reaction mine" : "reaction"}
      aria-label={`${joinNames(reactorNames(props.reaction, props.users, props.actorId))} reacted with :${props.reaction.name}:`}
      onMouseEnter={show}
      onMouseLeave={() => setAnchor(null)}
    >
      <Emoji name={props.reaction.name} /> {props.reaction.count}
      {anchor &&
        createPortal(
          <span
            className="reaction-tooltip"
            role="tooltip"
            style={{ left: anchor.left, top: anchor.top }}
          >
            <span className="reaction-tooltip-emoji">
              <Emoji name={props.reaction.name} />
            </span>
            <span>
              {joinNames(reactorNames(props.reaction, props.users, props.actorId))} reacted with{" "}
              <span className="reaction-tooltip-name">:{props.reaction.name}:</span>
            </span>
          </span>,
          document.body,
        )}
    </span>
  );
}

export function Reactions(props: { reactions: Reaction[]; users: User[]; actorId: string | null }) {
  if (props.reactions.length === 0) {
    return null;
  }
  return (
    <div className="reactions">
      {props.reactions.map((reaction) => (
        <ReactionPill
          key={reaction.name}
          reaction={reaction}
          users={props.users}
          actorId={props.actorId}
        />
      ))}
    </div>
  );
}
