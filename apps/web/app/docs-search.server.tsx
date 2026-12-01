import { SERVICES } from "@worlds/services";
import type { ReactElement } from "react";

import type { DocsSearchEntry } from "./docs-search";
import { googlePickerExamples } from "./google-picker-examples.server";
import { endpointsByTag, fieldsOf, typeAnchor, typeGroups, type OpenApiDocument } from "./openapi";
import { pageSections } from "./page-outline.server";
import { ClientContent, loader as clientLoader } from "./routes/client";
import { DocsContent, loader as docsLoader } from "./routes/docs";
import { GooglePickerContent } from "./routes/google-picker";
import { JiraContent } from "./routes/jira";
import { LinearContent } from "./routes/linear";
import { SlackContent } from "./routes/slack";

function docsPage(page: string, path: string, element: ReactElement): DocsSearchEntry[] {
  return pageSections(element).map(({ id, title, text }) => ({
    page,
    title,
    href: `${path}#${id}`,
    text,
  }));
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
    ...docsPage("Get started", "/docs", <DocsContent examples={docs.examples} />),
    ...docsPage("TypeScript client", "/docs/client", <ClientContent examples={client.examples} />),
    ...docsPage("Slack", "/docs/slack", <SlackContent spec={spec} />),
    ...docsPage("Jira", "/docs/jira", <JiraContent spec={spec} />),
    ...docsPage("Linear", "/docs/linear", <LinearContent spec={spec} />),
    ...docsPage(
      "Google Picker",
      "/docs/google-picker",
      <GooglePickerContent spec={spec} examples={googlePicker} />,
    ),
    ...endpointEntries(spec),
    ...typeEntries(spec),
  ];
}
