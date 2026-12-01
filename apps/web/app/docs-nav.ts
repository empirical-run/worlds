export type DocsNavGroup = { heading?: string; links: { to: string; label: string }[] };

export const DOCS_NAV: DocsNavGroup[] = [
  { links: [{ to: "/docs", label: "Get started" }] },
  {
    heading: "Reference",
    links: [
      { to: "/docs/api", label: "API" },
      { to: "/docs/types", label: "Types" },
      { to: "/docs/client", label: "TypeScript client" },
    ],
  },
  {
    heading: "Services",
    links: [
      { to: "/docs/slack", label: "Slack" },
      { to: "/docs/jira", label: "Jira" },
      { to: "/docs/linear", label: "Linear" },
      { to: "/docs/google-picker", label: "Google Picker" },
    ],
  },
];
