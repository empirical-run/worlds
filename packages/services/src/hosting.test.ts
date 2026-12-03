import { describe, expect, it } from "vitest";

import { migrateServices } from "./hosting";

function memoryStorage(entries: Record<string, unknown>) {
  const values = new Map(Object.entries(entries));
  const storage = {
    get: async (key: string) => structuredClone(values.get(key)),
    put: async (key: string, value: unknown) => {
      values.set(key, structuredClone(value));
    },
  };
  return { values, storage: storage as Pick<DurableObjectStorage, "get" | "put"> };
}

const alice = { name: "alice", email: "alice@acme.test" };

describe("migrateServices", () => {
  it("moves worlds created before UserSpec to full_name", async () => {
    const { values, storage } = memoryStorage({
      "slack:state": { team: { id: "T1" }, users: [{ ...alice, id: "U1", real_name: "Alice" }] },
      jira: {
        state: { users: [{ ...alice, account_id: "a1", display_name: "Alice" }] },
        issues: [],
      },
      linear: { state: { users: [{ ...alice, id: "l1", display_name: "Alice" }] }, issues: [] },
      google: {
        state: { users: [{ id: "g1", email: "Alice.T@acme.test", name: "Alice" }] },
        files: [],
      },
    });

    await migrateServices(storage as DurableObjectStorage);

    expect(values.get("slack:state")).toEqual({
      team: { id: "T1" },
      users: [{ ...alice, id: "U1", full_name: "Alice" }],
    });
    expect(values.get("jira")).toEqual({
      state: { users: [{ ...alice, account_id: "a1", full_name: "Alice" }] },
      issues: [],
    });
    expect(values.get("linear")).toEqual({
      state: { users: [{ ...alice, id: "l1", full_name: "Alice" }] },
      issues: [],
    });
    expect(values.get("google")).toEqual({
      state: {
        users: [{ id: "g1", email: "Alice.T@acme.test", name: "alice.t", full_name: "Alice" }],
      },
      files: [],
    });
    expect(values.get("world:migrations")).toEqual({ slack: 1, jira: 1, linear: 1, google: 1 });
  });

  it("leaves new worlds and worlds without a service alone", async () => {
    const jira = { state: { users: [{ ...alice, account_id: "a1", full_name: "Alice" }] } };
    const google = { state: { users: [{ id: "g1", ...alice, full_name: "Alice" }] } };
    const { values, storage } = memoryStorage({ jira, google });

    await migrateServices(storage as DurableObjectStorage);

    expect(values.get("jira")).toEqual(jira);
    expect(values.get("google")).toEqual(google);
    expect(values.has("slack:state")).toBe(false);
    expect(values.has("linear")).toBe(false);
  });

  it("runs each migration once", async () => {
    const { values, storage } = memoryStorage({
      "world:migrations": { slack: 1, jira: 1, linear: 1, google: 1 },
      jira: { state: { users: [{ ...alice, display_name: "Alice" }] } },
    });

    await migrateServices(storage as DurableObjectStorage);

    expect(values.get("jira")).toEqual({ state: { users: [{ ...alice, display_name: "Alice" }] } });
  });
});
