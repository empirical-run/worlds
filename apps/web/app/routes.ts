import { index, prefix, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("docs", "routes/docs.tsx"),
  route("docs/api", "routes/api-reference.tsx"),
  route("docs/types", "routes/types.tsx"),
  route("docs/google-picker", "routes/google-picker.tsx"),
  route("docs/search.json", "routes/docs-search-index.ts"),
  route("privacy", "routes/privacy.tsx"),
  route("account", "routes/account.tsx"),
  route("teams/new", "routes/new-team.tsx"),
  route("invite/:token", "routes/invite.tsx"),
  ...prefix("teams/:teamId", [
    route("worlds", "routes/worlds.tsx"),
    route("worlds/:worldId", "routes/world.tsx"),
    route("aliases", "routes/aliases.tsx"),
    route("aliases/:name", "routes/alias.tsx"),
    route("settings", "routes/settings.tsx"),
  ]),
  route("worlds", "routes/team-redirect.tsx", { id: "redirect-worlds" }),
  route("worlds/:worldId", "routes/team-redirect.tsx", { id: "redirect-world" }),
  route("aliases", "routes/team-redirect.tsx", { id: "redirect-aliases" }),
  route("aliases/:name", "routes/team-redirect.tsx", { id: "redirect-alias" }),
  route("settings", "routes/team-redirect.tsx", { id: "redirect-settings" }),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
