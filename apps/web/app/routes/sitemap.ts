import { DOCS_NAV } from "../docs-nav";
import type { Route } from "./+types/sitemap";

const PUBLIC_PATHS = [
  "/",
  ...DOCS_NAV.flatMap((group) => group.links.map((link) => link.to)),
  "/privacy",
];

export function loader({ request }: Route.LoaderArgs) {
  const { origin } = new URL(request.url);
  const urls = PUBLIC_PATHS.map((path) => `  <url><loc>${origin}${path}</loc></url>`).join("\n");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      },
    },
  );
}
