import type { ServiceHosting, ServiceRuntime } from "@worlds/contract/hosting";
import { googleHosting } from "@worlds/google/hosting";
import { jiraHosting } from "@worlds/jira/hosting";
import { linearHosting } from "@worlds/linear/hosting";
import { slackHosting } from "@worlds/slack/hosting";

import { SERVICES, type ServiceName, type ServiceSpec, type ServiceState } from "./index";

export const HOSTING: {
  [Name in ServiceName]: ServiceHosting<ServiceSpec<Name>, ServiceState<Name>>;
} = { slack: slackHosting, jira: jiraHosting, linear: linearHosting, google: googleHosting };

export type ServiceRuntimes = {
  [Name in ServiceName]: ServiceRuntime<ServiceSpec<Name>, ServiceState<Name>>;
};

export function serviceRuntimes(storage: DurableObjectStorage): ServiceRuntimes {
  return Object.fromEntries(
    SERVICES.map(({ name }) => [name, HOSTING[name].runtime(storage)]),
  ) as ServiceRuntimes;
}

const MIGRATIONS_KEY = "world:migrations";

export async function migrateServices(storage: DurableObjectStorage): Promise<void> {
  const applied = (await storage.get<Partial<Record<ServiceName, number>>>(MIGRATIONS_KEY)) ?? {};
  const next = { ...applied };
  for (const { name } of SERVICES) {
    const migrations = HOSTING[name].migrations;
    for (const migration of migrations.slice(applied[name] ?? 0)) {
      await migration(storage);
    }
    next[name] = migrations.length;
  }
  if (SERVICES.some(({ name }) => next[name] !== applied[name])) {
    await storage.put(MIGRATIONS_KEY, next);
  }
}
