import createFetchClient, { type Client, type ClientOptions } from "openapi-fetch";

import type { paths, WorldServices } from "./openapi.js";

export type * from "./openapi.js";

export type WorldsClientOptions = ClientOptions & { apiKey?: string };

export type ServiceName = keyof WorldServices;

export type ServicePaths<Name extends ServiceName> = {
  [Path in keyof paths as Path extends `/_worlds/${Name}/${string}` ? Path : never]: paths[Path];
};

export type ServiceClient<Name extends ServiceName> = Client<ServicePaths<Name>>;

export type WorldClients = { readonly [Name in ServiceName]: ServiceClient<Name> };

export type WorldRef = {
  id: string;
  services: { [Name in ServiceName]?: { control_url: string } };
};

const SERVICE_NAMES: Record<ServiceName, true> = {
  slack: true,
  jira: true,
  linear: true,
  google: true,
};

export function createClient({
  baseUrl = "https://makeworlds.dev",
  ...options
}: WorldsClientOptions = {}) {
  return Object.assign(connect<paths>({ ...options, baseUrl }), {
    world(world: WorldRef): WorldClients {
      const clients = {} as WorldClients;
      for (const name of Object.keys(SERVICE_NAMES) as ServiceName[]) {
        const service = world.services[name];
        Object.defineProperty(clients, name, {
          enumerable: service !== undefined,
          get() {
            if (!service) {
              throw new Error(`World ${world.id} has no ${name} service.`);
            }
            const client = connect({ ...options, baseUrl: service.control_url });
            Object.defineProperty(clients, name, { value: client, enumerable: true });
            return client;
          },
          configurable: true,
        });
      }
      return clients;
    },
  });
}

function connect<Paths extends {}>({ apiKey, ...options }: WorldsClientOptions): Client<Paths> {
  const client = createFetchClient<Paths>(options);
  if (apiKey) {
    client.use({
      onRequest({ request }) {
        request.headers.set("authorization", `Bearer ${apiKey}`);
      },
    });
  }
  return client;
}

export type WorldsClient = ReturnType<typeof createClient>;
