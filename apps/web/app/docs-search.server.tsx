import { SERVICES } from "@worlds/services";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { DocsSearchEntry } from "./docs-search";
import { googlePickerExamples } from "./google-picker-examples.server";
import { endpointsByTag, fieldsOf, typeAnchor, typeGroups, type OpenApiDocument } from "./openapi";
import { ClientContent, loader as clientLoader } from "./routes/client";
import { DocsContent, loader as docsLoader } from "./routes/docs";
import { GooglePickerContent } from "./routes/google-picker";
import { JiraContent } from "./routes/jira";
import { LinearContent } from "./routes/linear";
import { SlackContent } from "./routes/slack";

const SECTION = /<section[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g;
const HEADING = /<h2[^>]*>([\s\S]*?)<\/h2>/;
const CODE_BLOCK = /<pre[\s\S]*?<\/pre>/g;
const TAG = /<[^>]+>/g;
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
    .replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, " ")
    .replace(/\s([.,:;)])/g, "$1")
    .replace(/\(\s/g, "(")
    .trim();
}

function pageSections(page: string, path: string, element: ReactElement): DocsSearchEntry[] {
  const html = renderToStaticMarkup(element);
  return [...html.matchAll(SECTION)].map(([, id, body]) => {
    const heading = body.match(HEADING)?.[1] ?? "";
    return {
      page,
      title: plainText(heading),
      href: `${path}#${id}`,
      text: plainText(body.replace(HEADING, "").replace(CODE_BLOCK, " ")),
    };
  });
}

function endpointEntries(spec: OpenApiDocument): DocsSearchEntry[] {
  return endpointsByTag(spec).flatMap(([tag, endpoints]) =>
    endpoints.map(({ method, path, operation, anchor }) => ({
      page: "API reference",
      title: operation.summary ?? path,
      href: `/docs/api#${anchor}`,
      text: [`${method.toUpperCase()} ${path}`, tag, operation.description]
        .filter(Boolean)
        .join(" · "),
    })),
  );
}

function typeEntries(spec: OpenApiDocument): DocsSearchEntry[] {
  const groups = typeGroups(
    spec,
    SERVICES.map((service) => service.title),
  );
  return groups.flatMap(({ types }) =>
    types.map(([name, schema]) => ({
      page: "Types",
      title: name,
      href: `/docs/types#${typeAnchor(name)}`,
      text: [
        schema.description,
        fieldsOf(schema, spec)
          ?.map((field) => field.name)
          .join(" "),
      ]
        .filter(Boolean)
        .join(" · "),
    })),
  );
}

export async function buildDocsSearchIndex(spec: OpenApiDocument): Promise<DocsSearchEntry[]> {
  const [docs, client, googlePicker] = await Promise.all([
    docsLoader(),
    clientLoader(),
    googlePickerExamples(),
  ]);
  return [
    ...pageSections("Get started", "/docs", <DocsContent {...docs} />),
    ...pageSections("TypeScript client", "/docs/client", <ClientContent {...client} />),
    ...pageSections("Slack", "/docs/slack", <SlackContent spec={spec} />),
    ...pageSections("Jira", "/docs/jira", <JiraContent spec={spec} />),
    ...pageSections("Linear", "/docs/linear", <LinearContent spec={spec} />),
    ...pageSections(
      "Google Picker",
      "/docs/google-picker",
      <GooglePickerContent spec={spec} examples={googlePicker} />,
    ),
    ...endpointEntries(spec),
    ...typeEntries(spec),
  ];
}
