import { loadApiSpec } from "../api-spec.server";
import { buildDocsSearchIndex } from "../docs-search.server";
import type { Route } from "./+types/docs-search-index";

export async function loader({ request, context }: Route.LoaderArgs) {
  const spec = await loadApiSpec(context, request);
  return Response.json(await buildDocsSearchIndex(spec), {
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
