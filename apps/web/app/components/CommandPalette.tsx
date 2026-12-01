import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate } from "react-router";

import { DOCS_NAV } from "../docs-nav";
import {
  DOCS_SEARCH_INDEX_PATH,
  type DocsSearchEntry,
  matchesAll,
  queryTerms,
  searchDocs,
  snippet,
} from "../docs-search";
import type { RootData } from "../root";
import { teamPath } from "../teams";
import { TextButton } from "./Button";

type PaletteItem = { href: string; title: string; hint?: string; snippet?: string };
type PaletteGroup = { title: string; items: PaletteItem[] };
type IndexState =
  | { status: "idle" | "loading" | "error" }
  | { status: "ready"; entries: DocsSearchEntry[] };

const DOCS_RESULT_LIMIT = 30;
const DOCS_RESULTS_PER_PAGE = 8;
const SKELETON_ROWS = 3;

function navigationItems(account: RootData["account"]): PaletteItem[] {
  const teamItems = (account?.teams ?? []).flatMap((team) =>
    (["Worlds", "Aliases", "Settings"] as const).map((title) => ({
      title,
      hint: team.name,
      href: teamPath(team.id, `/${title.toLowerCase()}`),
    })),
  );
  return [
    ...teamItems,
    ...DOCS_NAV.flatMap(({ heading, links }) =>
      links.map(({ to, label }) => ({
        title: label,
        hint: heading ? `Docs · ${heading}` : "Docs",
        href: to,
      })),
    ),
    { title: "Home", href: "/" },
    ...(account
      ? [
          { title: "New team", href: "/teams/new" },
          { title: "Account", href: "/account" },
        ]
      : [{ title: "Sign in", href: "/account" }]),
    { title: "Privacy policy", href: "/privacy" },
  ];
}

function docsGroups(entries: DocsSearchEntry[], terms: string[]): PaletteGroup[] {
  const groups = new Map<string, PaletteItem[]>();
  for (const entry of searchDocs(entries, terms, DOCS_RESULT_LIMIT)) {
    const items = groups.get(entry.page) ?? [];
    if (items.length < DOCS_RESULTS_PER_PAGE) {
      items.push({ title: entry.title, href: entry.href, snippet: snippet(entry.text, terms) });
    }
    groups.set(entry.page, items);
  }
  return [...groups].map(([title, items]) => ({ title, items }));
}

function useDocsSearchIndex() {
  const [state, setState] = useState<IndexState>({ status: "idle" });
  const load = useCallback(() => {
    setState((current) =>
      current.status === "idle" || current.status === "error" ? { status: "loading" } : current,
    );
  }, []);
  useEffect(() => {
    if (state.status !== "loading") {
      return;
    }
    let current = true;
    fetch(DOCS_SEARCH_INDEX_PATH)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`docs search index: ${response.status}`);
        }
        return response.json() as Promise<DocsSearchEntry[]>;
      })
      .then(
        (entries) => current && setState({ status: "ready", entries }),
        () => current && setState({ status: "error" }),
      );
    return () => {
      current = false;
    };
  }, [state.status]);
  return { state, load };
}

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

function useShortcutLabel() {
  const [label, setLabel] = useState("⌘K");
  useEffect(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.userAgent)) {
      setLabel("Ctrl K");
    }
  }, []);
  return label;
}

export function useCommandPalette(account: RootData["account"]) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const { state: index, load } = useDocsSearchIndex();
  const navigate = useNavigate();
  const listId = useId();
  const shortcut = useShortcutLabel();
  const terms = useMemo(() => queryTerms(query), [query]);

  const groups = useMemo(() => {
    const navigation = navigationItems(account).filter((item) =>
      matchesAll(`${item.title} ${item.hint ?? ""}`, terms),
    );
    const docs =
      index.status === "ready" && terms.length > 0 ? docsGroups(index.entries, terms) : [];
    return [{ title: "Go to", items: navigation }, ...docs].filter(
      (group) => group.items.length > 0,
    );
  }, [account, index, terms]);
  const items = groups.flatMap((group) => group.items);
  const activePosition = Math.min(active, items.length - 1);
  const optionId = (position: number) => `${listId}-${position}`;

  const open = useCallback(() => {
    const element = dialog.current;
    if (!element || element.open) {
      return;
    }
    setQuery("");
    setActive(0);
    element.showModal();
    input.current?.focus();
    load();
  }, [load]);
  const close = useCallback(() => dialog.current?.close(), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const commandK =
        event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey;
      const slash =
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTypingTarget(event.target);
      if (!commandK && !slash) {
        return;
      }
      event.preventDefault();
      if (commandK && dialog.current?.open) {
        close();
        return;
      }
      open();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, close]);

  useEffect(() => {
    const element = dialog.current;
    const closeOnBackdrop = (event: MouseEvent) => {
      if (event.target === element) {
        element?.close();
      }
    };
    element?.addEventListener("click", closeOnBackdrop);
    return () => element?.removeEventListener("click", closeOnBackdrop);
  }, []);

  const activeOptionId = optionId(activePosition);
  useEffect(() => {
    document.getElementById(activeOptionId)?.scrollIntoView({ block: "nearest" });
  }, [activeOptionId]);

  const go = (item: PaletteItem | undefined) => {
    if (!item) {
      return;
    }
    close();
    void navigate(item.href);
  };

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const move = moves[event.key];
    if (move !== undefined && items.length > 0) {
      event.preventDefault();
      setActive((activePosition + move + items.length) % items.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      go(items[activePosition]);
    }
  };

  const searching = terms.length > 0;
  let position = 0;
  const dialogElement = (
    <dialog ref={dialog} className="dialog palette" aria-label="Search and go to">
      <div className="palette-search">
        <SearchIcon />
        <input
          ref={input}
          className="palette-input"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={items.length > 0 ? activeOptionId : undefined}
          aria-autocomplete="list"
          placeholder="Search docs or go to…"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onInputKeyDown}
        />
        <kbd>Esc</kbd>
      </div>
      <div className="palette-results" id={listId} role="listbox" aria-label="Results">
        {groups.map((group) => (
          <div className="palette-group" role="group" aria-label={group.title} key={group.title}>
            <p className="palette-heading" aria-hidden="true">
              {group.title}
            </p>
            {group.items.map((item) => {
              const itemPosition = position++;
              return (
                <Link
                  key={`${item.href} ${item.hint ?? ""}`}
                  id={optionId(itemPosition)}
                  className="palette-option"
                  role="option"
                  aria-selected={itemPosition === activePosition}
                  to={item.href}
                  tabIndex={-1}
                  onClick={close}
                  onPointerMove={() => setActive(itemPosition)}
                >
                  <span className="palette-option-title">
                    <span>
                      <Highlight text={item.title} terms={terms} />
                    </span>
                    {item.hint && <span className="palette-option-hint">{item.hint}</span>}
                  </span>
                  {item.snippet && (
                    <span className="palette-option-snippet">
                      <Highlight text={item.snippet} terms={terms} />
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
        {searching && (index.status === "loading" || index.status === "idle") && (
          <div className="palette-group" aria-hidden="true">
            <p className="palette-heading">Docs</p>
            {Array.from({ length: SKELETON_ROWS }, (_, row) => (
              <div className="palette-option palette-skeleton" key={row}>
                <span className="skeleton-bar skeleton-title" />
                <span className="skeleton-bar skeleton-text" />
              </div>
            ))}
          </div>
        )}
        {searching && index.status === "error" && (
          <p className="palette-status" role="alert">
            Docs search failed to load. <TextButton onClick={load}>Try again</TextButton>
          </p>
        )}
        {searching && index.status === "ready" && items.length === 0 && (
          <p className="palette-status">No results for “{query.trim()}”.</p>
        )}
      </div>
    </dialog>
  );
  return { open, load, shortcut, dialog: dialogElement };
}

export type CommandPalette = ReturnType<typeof useCommandPalette>;

const TRIGGER_SHORTCUTS = "Meta+K Control+K /";

export function SearchField({ palette }: { palette: CommandPalette }) {
  return (
    <button
      className="search-field"
      type="button"
      aria-keyshortcuts={TRIGGER_SHORTCUTS}
      onClick={palette.open}
      onPointerEnter={palette.load}
      onFocus={palette.load}
    >
      <SearchIcon />
      <span className="search-field-label">Search docs</span>
      <kbd>{palette.shortcut}</kbd>
    </button>
  );
}

export function SearchButton({ palette }: { palette: CommandPalette }) {
  return (
    <button
      className="search-button"
      type="button"
      aria-label="Search"
      aria-keyshortcuts={TRIGGER_SHORTCUTS}
      onClick={palette.open}
    >
      <SearchIcon size={20} />
    </button>
  );
}

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) {
    return text;
  }
  const pattern = new RegExp(
    `(${terms.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "gi",
  );
  return text
    .split(pattern)
    .map((part, index) => (index % 2 === 1 ? <mark key={index}>{part}</mark> : part));
}

function SearchIcon({ size = 16 }: { size?: number }) {
  return (
    <svg className="search-icon" width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="7" cy="7" r="4.75" />
      <path d="M10.5 10.5L14 14" />
    </svg>
  );
}
