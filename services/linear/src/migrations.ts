import { renameKey, type Migration, type StoredRecord } from "@worlds/contract/hosting";

import { STATE_KEY } from "./service";

type Stored = { state: { users: StoredRecord[] } };

const userFullName: Migration = async (storage) => {
  const data = await storage.get<Stored>(STATE_KEY);
  if (!data) {
    return;
  }
  const users = data.state.users.map((user) => renameKey(user, "display_name", "full_name"));
  await storage.put(STATE_KEY, { ...data, state: { ...data.state, users } });
};

export const linearMigrations: readonly Migration[] = [userFullName];
