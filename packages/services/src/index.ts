import { z } from "@hono/zod-openapi";
import { google } from "@worlds/google/contract";
import { jira } from "@worlds/jira/contract";
import { linear } from "@worlds/linear/contract";
import { slack } from "@worlds/slack/contract";

export const SERVICES = [slack, jira, linear, google] as const;

type ServiceContract = (typeof SERVICES)[number];

export type ServiceName = ServiceContract["name"];

export type ServiceHost = ServiceContract["hosts"][number];

type Contract<Name extends ServiceName> = Extract<ServiceContract, { name: Name }>;

export type ServiceSpec<Name extends ServiceName> = z.output<Contract<Name>["spec"]>;

export type ServiceState<Name extends ServiceName> = z.output<Contract<Name>["state"]>;

export type WorldSpecs = { [Name in ServiceName]?: ServiceSpec<Name> };

export type WorldStates = { [Name in ServiceName]: ServiceState<Name> | null };

type ServiceUrls<Name extends ServiceName> = z.output<Contract<Name>["urls"]> & {
  title: string;
  ui_url: string;
  control_url: string;
};

export type WorldServices = { [Name in ServiceName]?: ServiceUrls<Name> };

type PresentStates = { [Name in ServiceName]?: ServiceState<Name> };

export const SERVICE_NAMES = SERVICES.map((service) => service.name) as [
  ServiceName,
  ...ServiceName[],
];

export function specifiedServices(specs: WorldSpecs): ServiceName[] {
  return SERVICES.filter((service) => specs[service.name] !== undefined).map(
    (service) => service.name,
  );
}

type StarterSpecs = { [Name in ServiceName]: z.input<Contract<Name>["spec"]> };

const STARTER_SPECS = byService<StarterSpecs>((service) => service.starter);

export function starterSpecs(names: readonly string[]): Partial<StarterSpecs> {
  return Object.fromEntries(
    SERVICES.filter((service) => names.includes(service.name)).map((service) => [
      service.name,
      STARTER_SPECS[service.name],
    ]),
  );
}

export function resolveHost(
  host: string,
): { service: ServiceContract; host: ServiceHost } | undefined {
  for (const service of SERVICES) {
    for (const candidate of service.hosts) {
      if (candidate === host) {
        return { service, host: candidate };
      }
    }
  }
  return undefined;
}

function byService<Shape extends Record<ServiceName, unknown>>(
  build: (service: ServiceContract) => Shape[ServiceName],
): Shape {
  return Object.fromEntries(SERVICES.map((service) => [service.name, build(service)])) as Shape;
}

export function worldServices(
  origin: (host: ServiceHost) => string,
  services: readonly string[],
): WorldServices {
  return Object.fromEntries(
    SERVICES.filter((service) => services.includes(service.name)).map((service) => [
      service.name,
      {
        ...service.urlsFor(origin),
        title: service.title,
        ui_url: service.uiUrl(origin),
        control_url: origin(service.name),
      },
    ]),
  );
}

export function withSpecs(services: WorldServices, states: WorldStates) {
  return Object.fromEntries(
    Object.entries(services).map(([name, service]) => [
      name,
      { ...service, spec: states[name as ServiceName] },
    ]),
  );
}

export function presentStates(states: WorldStates): PresentStates {
  return Object.fromEntries(Object.entries(states).filter(([, state]) => state !== null));
}

export function serviceTitles(conjunction: "and" | "or"): string {
  const titles = SERVICES.map((service) => service.title);
  const last = titles.pop();
  return titles.length ? `${titles.join(", ")} ${conjunction} ${last}` : (last ?? "");
}

export function specProblems(specs: WorldSpecs): string[] {
  return SERVICES.flatMap((service) =>
    specs[service.name] === undefined
      ? []
      : service
          .problems(specs[service.name])
          .map((problem) => `services.${service.name}.${problem}`),
  );
}

function serviceSchema(service: ServiceContract) {
  return service.urls.extend({
    title: z.string().openapi({ example: service.title }),
    ui_url: z.url().openapi({ description: `The world's ${service.title} UI.` }),
    control_url: z.url().openapi({
      description: `The base URL of the world's ${service.title} controls, the /_worlds/${service.name}/* routes.`,
    }),
  });
}

function schemaName(service: ServiceContract, suffix: string): string {
  return `${service.title.replaceAll(" ", "")}${suffix}`;
}

export const WorldServicesSchema = z
  .object(
    byService<{ [Name in ServiceName]: z.ZodOptional<z.ZodType<ServiceUrls<Name>>> }>((service) =>
      serviceSchema(service)
        .openapi(schemaName(service, "Service"), {
          description: `${service.title} in a world: its UI and the URLs your app talks to.`,
        })
        .optional(),
    ),
  )
  .openapi("WorldServices", {
    description: "The world's services by name. A service the world doesn't have is left out.",
  });

export const WorldServicesCreatedSchema = z
  .object(
    byService<Record<ServiceName, z.ZodOptional<z.ZodType>>>((service) =>
      serviceSchema(service)
        .extend({ spec: service.state })
        .openapi(schemaName(service, "Created"), {
          description: `${service.title} in a new world: its URLs and effective spec.`,
        })
        .optional(),
    ),
  )
  .openapi("WorldServicesCreated", {
    description: "The new world's services by name, each with its effective spec.",
  });

export const WorldServiceSpecsSchema = z
  .object(
    byService<{
      [Name in ServiceName]: z.ZodOptional<Contract<Name>["spec"]>;
    }>((service) => service.spec.optional()),
  )
  .openapi("WorldServiceSpecs", {
    description: "A spec for each service the world should have. Give at least one.",
  });

export const WorldServiceStatesSchema = z
  .object(
    byService<{
      [Name in ServiceName]: z.ZodOptional<Contract<Name>["state"]>;
    }>((service) => service.state.optional()),
  )
  .openapi("WorldServiceStates", {
    description:
      "Each service's spec with generated ids, credentials and tokens filled in. A service the world doesn't have is left out.",
  });
