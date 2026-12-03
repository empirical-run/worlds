import type { Migration, StoredRecord } from "@worlds/contract/hosting";

import { STATE_KEY } from "./service";

type Stored = { state: { users: StoredRecord[] } };

function handleFromEmail(email: string): string {
  return email
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "-")
    .slice(0, 80);
}

function withHandle(user: StoredRecord): StoredRecord {
  if ("full_name" in user) {
    return user;
  }
  const { name, ...rest } = user;
  return { ...rest, name: handleFromEmail(String(user.email)), full_name: name };
}

const userHandleAndFullName: Migration = async (storage) => {
  const data = await storage.get<Stored>(STATE_KEY);
  if (!data) {
    return;
  }
  const users = data.state.users.map(withHandle);
  await storage.put(STATE_KEY, { ...data, state: { ...data.state, users } });
};

export const googleMigrations: readonly Migration[] = [userHandleAndFullName];
