import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { RailIndexLink } from "./components/Rail";

export type PageSection = { id: string; title: string; text: string };

const SECTION = /<section[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g;
const HEADING = /<h2[^>]*>([\s\S]*?)<\/h2>/;
const CODE_BLOCK = /<pre[\s\S]*?<\/pre>/g;
const TAG = /<[^>]+>/g;
const ENTITY = /&(?:amp|lt|gt|quot|#x27|#39);/g;
const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#x27;": "'",
  "&#39;": "'",
};

function plainText(html: string): string {
  return html
    .replace(TAG, " ")
    .replace(ENTITY, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, " ")
    .replace(/\s([.,:;)])/g, "$1")
    .replace(/\(\s/g, "(")
    .trim();
}

export function pageSections(element: ReactElement): PageSection[] {
  const html = renderToStaticMarkup(element);
  return [...html.matchAll(SECTION)].map(([, id, body]) => ({
    id,
    title: plainText(body.match(HEADING)?.[1] ?? ""),
    text: plainText(body.replace(HEADING, "").replace(CODE_BLOCK, " ")),
  }));
}

export function pageOutline(element: ReactElement): RailIndexLink[] {
  return pageSections(element).map(({ id, title }) => ({ id, label: title }));
}
