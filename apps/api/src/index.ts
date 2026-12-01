import { apiError, routes } from "@worlds/contract";
import { SERVICES } from "@worlds/services";
import { HTTPException } from "hono/http-exception";

import { authenticate } from "./auth";
import type { AppEnv } from "./context";
import { aliases } from "./routes/aliases";
import { apiKeys } from "./routes/api-keys";
import { invites } from "./routes/invites";
import { teams } from "./routes/teams";
import { worlds } from "./routes/worlds";

const app = routes<AppEnv>();

app.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  description: "An API key from Settings on makeworlds.dev, as Authorization: Bearer wk_live_…",
});
app.openAPIRegistry.registerComponent("securitySchemes", "sessionCookie", {
  type: "apiKey",
  in: "cookie",
  name: "worlds_session",
  description:
    "The session from signing in at makeworlds.dev. Requests that change data must come from makeworlds.dev.",
});

app.use("/api/*", authenticate);
app.route("/", teams);
app.route("/", apiKeys);
app.route("/", invites);
app.route("/", worlds);
app.route("/", aliases);

for (const service of SERVICES) {
  for (const route of service.routes) {
    app.openAPIRegistry.registerPath(route);
  }
}

app.doc31("/api/openapi.json", {
  openapi: "3.1.0",
  info: { title: "Worlds API", version: "1" },
  servers: [{ url: "https://makeworlds.dev" }],
  tags: [
    { name: "Worlds", description: "Create, list and archive worlds." },
    {
      name: "Aliases",
      description: "Fixed hosts, like staging-slack.makeworlds.dev, that you move between worlds.",
    },
    ...SERVICES.map((service) => ({
      name: `${service.title} world`,
      description: `Act inside a world's ${service.title}, on its own host.`,
    })),
    { name: "Teams", description: "Your teams and their members." },
    { name: "API keys", description: "Keys for calling the API from code." },
    { name: "Invites", description: "Links that let people join a team." },
  ],
});

app.notFound((c) => c.json(apiError("not_found", "No such endpoint."), 404));
app.onError((error, c) => {
  if (error instanceof HTTPException && error.status < 500) {
    return c.json(apiError("invalid_request", error.message), error.status);
  }
  console.error(error);
  return c.json(apiError("internal", "Something went wrong."), 500);
});

export default app;
