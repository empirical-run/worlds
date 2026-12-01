export const DOCS_SEARCH_INDEX_PATH = "/docs/search.json";

export type DocsSearchEntry = {
  page: string;
  title: string;
  href: string;
  text: string;
};

export function queryTerms(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

export function matchesAll(haystack: string, terms: string[]): boolean {
  const lower = haystack.toLowerCase();
  return terms.every((term) => lower.includes(term));
}

const Rank = {
  exactTitle: 0,
  titlePrefix: 1,
  titlePhrase: 2,
  titleTerms: 3,
  text: 4,
} as const;

function rank(entry: DocsSearchEntry, terms: string[]): number | null {
  if (!matchesAll(`${entry.title} ${entry.page} ${entry.text}`, terms)) {
    return null;
  }
  const title = entry.title.toLowerCase();
  const phrase = terms.join(" ");
  if (title === phrase) {
    return Rank.exactTitle;
  }
  if (title.startsWith(phrase)) {
    return Rank.titlePrefix;
  }
  if (title.includes(phrase)) {
    return Rank.titlePhrase;
  }
  return matchesAll(title, terms) ? Rank.titleTerms : Rank.text;
}

export function searchDocs(
  entries: DocsSearchEntry[],
  terms: string[],
  limit: number,
): DocsSearchEntry[] {
  return entries
    .flatMap((entry) => {
      const entryRank = rank(entry, terms);
      return entryRank === null ? [] : [{ entry, entryRank }];
    })
    .sort((a, b) => a.entryRank - b.entryRank)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

const SNIPPET_LEAD = 40;
const SNIPPET_LENGTH = 150;

export function snippet(text: string, terms: string[]): string {
  const lower = text.toLowerCase();
  const hits = terms.map((term) => lower.indexOf(term)).filter((index) => index >= 0);
  const first = hits.length > 0 ? Math.min(...hits) : 0;
  const wordStart = text.lastIndexOf(" ", Math.max(0, first - SNIPPET_LEAD)) + 1;
  const start = first <= SNIPPET_LEAD ? 0 : wordStart;
  const end = start + SNIPPET_LENGTH;
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}
