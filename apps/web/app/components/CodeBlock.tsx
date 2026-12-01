import { Fragment, useId, type ReactNode } from "react";

import { HoverCard } from "./HoverCard";

export type CodeLine = { content: string; color?: string }[];

export type CodeHint = { title: ReactNode; body: ReactNode };

export function CodeBlock({
  lines,
  hints,
}: {
  lines: CodeLine[];
  hints?: Record<string, CodeHint>;
}) {
  return (
    <pre>
      <code>
        <CodeTokens lines={lines} hints={hints} />
      </code>
    </pre>
  );
}

export function CodeTokens({
  lines,
  hints = {},
}: {
  lines: CodeLine[];
  hints?: Record<string, CodeHint>;
}) {
  return lines.map((line, row) => (
    <Fragment key={row}>
      {row > 0 && "\n"}
      {line.map((token, col) => {
        const text = token.content.trimEnd();
        const hint = Object.hasOwn(hints, text) ? hints[text] : undefined;
        return (
          <span key={col} style={{ color: token.color }}>
            {hint ? (
              <>
                <HintedToken text={text} hint={hint} />
                {token.content.slice(text.length)}
              </>
            ) : (
              token.content
            )}
          </span>
        );
      })}
    </Fragment>
  ));
}

const CARD_MARGIN = 16;

function HintedToken({ text, hint }: { text: string; hint: CodeHint }) {
  const cardId = useId();
  const place = (anchor: HTMLElement) => {
    const card = anchor.querySelector<HTMLElement>(".hover-card");
    if (!card) {
      return;
    }
    const rect = anchor.getBoundingClientRect();
    const maxLeft = window.innerWidth - card.offsetWidth - CARD_MARGIN;
    card.style.left = `${Math.max(CARD_MARGIN, Math.min(rect.left, maxLeft))}px`;
    card.style.top = `${rect.bottom + 6}px`;
  };
  return (
    <button
      type="button"
      className="code-hint hover-anchor"
      aria-describedby={cardId}
      onMouseEnter={(event) => place(event.currentTarget)}
      onFocus={(event) => place(event.currentTarget)}
    >
      {text}
      <HoverCard id={cardId} title={hint.title} className="code-hint-card">
        {hint.body}
      </HoverCard>
    </button>
  );
}
