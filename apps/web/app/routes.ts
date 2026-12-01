import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("docs", "routes/docs.tsx"),
  route("docs/api", "routes/api-reference.tsx"),
  route("docs/types", "routes/types.tsx"),
  route("docs/google-picker", "routes/google-picker.tsx"),
  route("privacy", "routes/privacy.tsx"),
  route("account", "routes/account.tsx"),
  route("worlds", "routes/worlds.tsx"),
  route("worlds/:worldId", "routes/world.tsx"),
  route("aliases", "routes/aliases.tsx"),
  route("aliases/:name", "routes/alias.tsx"),
  route("settings", "routes/settings.tsx"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
