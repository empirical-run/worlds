import type { WorldContext } from "@worlds/contract/hosting";
import { worldLabel } from "@worlds/db";
import {
  SERVICES,
  resolveHost,
  type ServiceName,
  type ServiceState,
  type WorldSpecs,
  type WorldStates,
} from "@worlds/services";
import { migrateServices, serviceRuntimes, type ServiceRuntimes } from "@worlds/services/hosting";
import { DurableObject } from "cloudflare:workers";

import type { Env } from "./env";
import { serviceOrigin } from "./origins";

export const HOST_HEADER = "x-worlds-host";
export const WORLD_ID_HEADER = "x-worlds-world-id";

const ARCHIVED_KEY = "world:archived";
const WORLD_ID_KEY = "world:id";
const ALIAS_KEY = "world:alias";

export class World extends DurableObject<Env> {
  private runtimes: ServiceRuntimes | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(() => migrateServices(ctx.storage));
  }

  async fetch(request: Request): Promise<Response> {
    const target = resolveHost(request.headers.get(HOST_HEADER) ?? "");
    const worldId = request.headers.get(WORLD_ID_HEADER);
    if (!target || !worldId) {
      return Response.json({ ok: false, error: "unknown_service" }, { status: 404 });
    }
    await this.rememberWorldId(worldId);
    const runtime = this.services()[target.service.name];
    return runtime.fetch(request, target.host, await this.world(worldId));
  }

  async alarm(): Promise<void> {
    if (await this.ctx.storage.get<boolean>(ARCHIVED_KEY)) {
      return;
    }
    const worldId = await this.ctx.storage.get<string>(WORLD_ID_KEY);
    const world = worldId ? await this.world(worldId) : null;
    const due: number[] = [];
    for (const { name } of SERVICES) {
      const runtime = this.services()[name];
      await runtime.alarm(world);
      const next = await runtime.nextDue();
      if (next !== null) {
        due.push(next);
      }
    }
    if (due.length) {
      await this.ctx.storage.setAlarm(Math.min(...due));
    }
  }

  async setup(worldId: string, specs: WorldSpecs): Promise<WorldStates> {
    await this.rememberWorldId(worldId);
    const world = await this.world(worldId);
    const states: [ServiceName, unknown][] = [];
    for (const { name } of SERVICES) {
      states.push([name, await this.setupService(name, specs, world)]);
    }
    return Object.fromEntries(states) as WorldStates;
  }

  async states(): Promise<WorldStates> {
    const states: [ServiceName, unknown][] = [];
    for (const { name } of SERVICES) {
      states.push([name, await this.services()[name].state()]);
    }
    return Object.fromEntries(states) as WorldStates;
  }

  async setAlias(alias: string | null): Promise<void> {
    if (alias) {
      await this.ctx.storage.put(ALIAS_KEY, alias);
    } else {
      await this.ctx.storage.delete(ALIAS_KEY);
    }
    this.runtimes = null;
  }

  async archive(): Promise<void> {
    await this.ctx.storage.put(ARCHIVED_KEY, true);
    await this.ctx.storage.deleteAlarm();
  }

  private async setupService<Name extends ServiceName>(
    name: Name,
    specs: WorldSpecs,
    world: WorldContext,
  ): Promise<ServiceState<Name> | null> {
    const spec = specs[name];
    return spec === undefined ? null : this.services()[name].setup(spec, world);
  }

  private async world(worldId: string): Promise<WorldContext> {
    const label = (await this.ctx.storage.get<string>(ALIAS_KEY)) ?? worldLabel(worldId);
    return { worldId, origin: (host) => serviceOrigin(this.env, label, host) };
  }

  private async rememberWorldId(worldId: string): Promise<void> {
    if ((await this.ctx.storage.get<string>(WORLD_ID_KEY)) !== worldId) {
      await this.ctx.storage.put(WORLD_ID_KEY, worldId);
    }
  }

  private services(): ServiceRuntimes {
    this.runtimes ??= serviceRuntimes(this.ctx.storage);
    return this.runtimes;
  }
}
