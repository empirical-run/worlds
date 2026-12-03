import { renameKey, type Migration, type StoredRecord } from "@worlds/contract/hosting";

import { SPEC_STATE_KEY } from "./service";

type Stored = { users: StoredRecord[] };

const userFullName: Migration = async (storage) => {
  const state = await storage.get<Stored>(SPEC_STATE_KEY);
  if (!state) {
    return;
  }
  const users = state.users.map((user) => renameKey(user, "real_name", "full_name"));
  await storage.put(SPEC_STATE_KEY, { ...state, users });
};

export const slackMigrations: readonly Migration[] = [userFullName];
