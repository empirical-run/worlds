export type WorldContext = { worldId: string; origin: (host: string) => string };

export type ServiceRuntime<Spec, State> = {
  setup(spec: Spec, world: WorldContext): Promise<State>;
  state(): Promise<State | null>;
  fetch(request: Request, host: string, world: WorldContext): Promise<Response>;
  alarm(world: WorldContext | null): Promise<void>;
  nextDue(): Promise<number | null>;
};

export type Page = "members-only" | "ui" | "asset" | null;

export type Migration = (storage: DurableObjectStorage) => Promise<void>;

export type ServiceHosting<Spec, State> = {
  runtime(storage: DurableObjectStorage): ServiceRuntime<Spec, State>;
  migrations: readonly Migration[];
  page(request: Request, url: URL, host: string): Page;
  error(status: number, code: string, message: string): Response;
  bannerStyle?: string;
};

export type StoredRecord = Record<string, unknown>;

export function renameKey(record: StoredRecord, from: string, to: string): StoredRecord {
  if (!(from in record) || to in record) {
    return record;
  }
  const { [from]: value, ...rest } = record;
  return { ...rest, [to]: value };
}
