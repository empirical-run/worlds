import { serviceHostname } from "@worlds/db";

import type { Env } from "./env";

export function serviceOrigin(env: Env, label: string, host: string): string {
  return `${env.WORLDS_SCHEME}://${serviceHostname(label, host, env.WORLDS_DOMAIN)}${env.WORLDS_PORT ? `:${env.WORLDS_PORT}` : ""}`;
}
