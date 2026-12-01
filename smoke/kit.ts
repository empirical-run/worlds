import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";

export const apiUrl = process.env.WORLDS_API_URL ?? "http://localhost:8791";
export const apiKey = process.env.WORLDS_API_KEY ?? "wk_live_smoke0smoke0smoke0smoke0smoke0smoke00";
const worldsPort = process.env.WORLDS_PORT ?? "8787";

export function worldOrigin(worldIdOrAlias: string, service: string): string {
  return `http://${worldIdOrAlias.replace(/^world_/, "")}-${service}.localhost:${worldsPort}`;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function waitFor<T>(
  predicate: () => T | false | null | undefined,
  timeoutMs = 10_000,
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = predicate();
    if (found) {
      return found;
    }
    await sleep(100);
  }
  return undefined;
}

export const sessionToken =
  process.env.WORLDS_SESSION_TOKEN ?? "smokesession0smokesession0smokesession0";

export const joinerToken =
  process.env.WORLDS_JOINER_SESSION_TOKEN ?? "smokejoiner0smokejoiner0smokejoiner0";

export type Auth = { key: string } | { session: string };

export async function api(
  method: string,
  path: string,
  body?: unknown,
  { auth = { key: apiKey }, team }: { auth?: Auth; team?: string } = {},
): Promise<{ status: number; body: any }> {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      ...("key" in auth
        ? { authorization: `Bearer ${auth.key}` }
        : { cookie: `worlds_session=${auth.session}`, origin: apiUrl }),
      ...(team ? { "x-team-id": team } : {}),
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

export type Received = { headers: IncomingHttpHeaders; body: string; url: string };

export function receiver(
  port: number,
  respond: (request: Received, response: ServerResponse) => void | Promise<void>,
): { close: () => Promise<void> } {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      void respond({ headers: req.headers, body, url: req.url ?? "/" }, res);
    });
  }).listen(port);
  return { close: () => new Promise((resolve) => server.close(() => resolve())) };
}
