import { and, asc, desc, eq, exists, gt, inArray, isNull, ne, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import { randomToken, sha256 } from "./crypto";
import {
  API_KEY_SECRET_PREFIX,
  isWorldLabel,
  newApiKeySecret,
  newId,
  worldIdFromLabel,
} from "./ids";
import {
  aliasChanges,
  aliases,
  apiKeys,
  identities,
  invites,
  memberships,
  sessions,
  teams,
  users,
  worlds,
  type Alias,
  type ApiKey,
  type Provider,
  type Membership,
  type Team,
  type User,
  type World,
} from "./schema";

export const TEAM_NAME_MAX = 80;
export const API_KEY_NAME_MAX = 80;
export const WORLD_NAME_MAX = 80;
export const SESSION_COOKIE = "worlds_session";

export type Profile = {
  provider: Provider;
  subject: string;
  email: string;
  name: string | null;
  picture: string | null;
};

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;

export type Db = ReturnType<typeof database>;

export function database(d1: D1Database) {
  return drizzle(d1, {
    schema: {
      users,
      identities,
      teams,
      memberships,
      sessions,
      apiKeys,
      invites,
      worlds,
      aliases,
      aliasChanges,
    },
  });
}

export async function signIn(db: Db, profile: Profile): Promise<User> {
  const details = { email: profile.email, name: profile.name, picture: profile.picture };
  const [linked] = await db
    .select({ user: users })
    .from(identities)
    .innerJoin(users, eq(users.id, identities.userId))
    .where(and(eq(identities.provider, profile.provider), eq(identities.subject, profile.subject)))
    .limit(1);
  if (linked) {
    const [user] = await db
      .update(users)
      .set(details)
      .where(eq(users.id, linked.user.id))
      .returning();
    return user ?? linked.user;
  }

  const identity = { provider: profile.provider, subject: profile.subject };
  const [sameEmail] = await db
    .select()
    .from(users)
    .where(eq(users.email, profile.email))
    .orderBy(asc(users.createdAt))
    .limit(1);
  if (sameEmail) {
    await db.insert(identities).values({ ...identity, userId: sameEmail.id });
    return sameEmail;
  }

  const userId = newId("user");
  const teamId = newId("team");
  const [[user]] = await db.batch([
    db
      .insert(users)
      .values({ id: userId, ...details })
      .returning(),
    db.insert(identities).values({ ...identity, userId }),
    db.insert(teams).values({ id: teamId, name: profile.name ?? profile.email }),
    db.insert(memberships).values({ teamId, userId, role: "owner" }),
  ]);
  if (!user) {
    throw new Error("user insert returned no row");
  }
  return user;
}

export type TeamMembership = { team: Team; role: Membership["role"] };

export async function teamsForUser(db: Db, userId: string): Promise<TeamMembership[]> {
  return db
    .select({ team: teams, role: memberships.role })
    .from(memberships)
    .innerJoin(teams, eq(teams.id, memberships.teamId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(memberships.createdAt));
}

export async function teamById(db: Db, teamId: string): Promise<Team | null> {
  const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  return team ?? null;
}

export async function membersOf(db: Db, teamId: string) {
  return db
    .select({ user: users, role: memberships.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.teamId, teamId))
    .orderBy(asc(memberships.createdAt));
}

export async function useKey(db: Db, key: string): Promise<ApiKey | null> {
  const [apiKey] = await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(apiKeys.keyHash, await sha256(key)), isNull(apiKeys.revokedAt)))
    .returning();
  return apiKey ?? null;
}

export async function providersFor(db: Db, userId: string): Promise<Provider[]> {
  const rows = await db
    .select({ provider: identities.provider })
    .from(identities)
    .where(eq(identities.userId, userId))
    .orderBy(asc(identities.createdAt));
  return rows.map((row) => row.provider);
}

export async function createTeam(db: Db, userId: string, name: string): Promise<Team> {
  const teamId = newId("team");
  const [[team]] = await db.batch([
    db.insert(teams).values({ id: teamId, name }).returning(),
    db.insert(memberships).values({ teamId, userId, role: "owner" }),
  ]);
  if (!team) {
    throw new Error("team insert returned no row");
  }
  return team;
}

export async function renameTeam(db: Db, teamId: string, name: string): Promise<Team> {
  const [team] = await db.update(teams).set({ name }).where(eq(teams.id, teamId)).returning();
  if (!team) {
    throw new Error(`team ${teamId} not found`);
  }
  return team;
}

export async function createSession(db: Db, userId: string): Promise<string> {
  const token = randomToken();
  await db.insert(sessions).values({
    tokenHash: await sha256(token),
    userId,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS),
  });
  return token;
}

export async function userForSession(db: Db, token: string): Promise<User | null> {
  const [row] = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, await sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return row?.user ?? null;
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, await sha256(token)));
}

export async function listKeys(db: Db, teamId: string): Promise<ApiKey[]> {
  return db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.teamId, teamId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));
}

export async function createKey(
  db: Db,
  teamId: string,
  createdBy: string,
  name: string,
): Promise<{ apiKey: ApiKey; secret: string }> {
  const secret = newApiKeySecret();
  const [apiKey] = await db
    .insert(apiKeys)
    .values({
      teamId,
      createdBy,
      name,
      keyHash: await sha256(secret),
      prefix: secret.slice(0, API_KEY_SECRET_PREFIX.length + 6),
    })
    .returning();
  if (!apiKey) {
    throw new Error("api key insert returned no row");
  }
  return { apiKey, secret };
}

export async function revokeKey(db: Db, teamId: string, keyId: string): Promise<boolean> {
  const revoked = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.teamId, teamId), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id });
  return revoked.length > 0;
}

export async function createWorld(
  db: Db,
  teamId: string,
  createdBy: string | null,
  name: string,
  services: string[],
): Promise<World> {
  const [world] = await db.insert(worlds).values({ teamId, createdBy, name, services }).returning();
  if (!world) {
    throw new Error("world insert returned no row");
  }
  return world;
}

export async function listWorlds(db: Db, teamIds: string[]): Promise<World[]> {
  if (!teamIds.length) {
    return [];
  }
  return db
    .select()
    .from(worlds)
    .where(and(inArray(worlds.teamId, teamIds), isNull(worlds.archivedAt)))
    .orderBy(desc(worlds.createdAt));
}

export async function liveWorld(db: Db, worldId: string): Promise<World | null> {
  const [world] = await db
    .select()
    .from(worlds)
    .where(and(eq(worlds.id, worldId), isNull(worlds.archivedAt)))
    .limit(1);
  return world ?? null;
}

export async function archiveWorld(db: Db, worldId: string): Promise<void> {
  await db.update(worlds).set({ archivedAt: new Date() }).where(eq(worlds.id, worldId));
}

export async function worldForLabel(db: Db, label: string): Promise<World | null> {
  if (isWorldLabel(label)) {
    return liveWorld(db, worldIdFromLabel(label));
  }
  const [row] = await db
    .select({ world: worlds })
    .from(aliases)
    .innerJoin(worlds, eq(worlds.id, aliases.worldId))
    .where(and(eq(aliases.name, label), isNull(worlds.archivedAt)))
    .limit(1);
  return row?.world ?? null;
}

export type Actor = { userId: string | null; keyId: string | null };

export type AliasWithWorld = { alias: Alias; world: World };

export async function listAliases(db: Db, teamIds: string[]): Promise<AliasWithWorld[]> {
  if (!teamIds.length) {
    return [];
  }
  return db
    .select({ alias: aliases, world: worlds })
    .from(aliases)
    .innerJoin(worlds, eq(worlds.id, aliases.worldId))
    .where(inArray(aliases.teamId, teamIds))
    .orderBy(asc(aliases.name));
}

export async function aliasByName(db: Db, name: string): Promise<AliasWithWorld | null> {
  const [row] = await db
    .select({ alias: aliases, world: worlds })
    .from(aliases)
    .innerJoin(worlds, eq(worlds.id, aliases.worldId))
    .where(eq(aliases.name, name))
    .limit(1);
  return row ?? null;
}

export async function aliasesForWorlds(db: Db, worldIds: string[]): Promise<Alias[]> {
  if (!worldIds.length) {
    return [];
  }
  return db
    .select()
    .from(aliases)
    .where(inArray(aliases.worldId, worldIds))
    .orderBy(asc(aliases.name));
}

export async function newestAliasOf(db: Db, worldId: string): Promise<string | null> {
  const [alias] = await db
    .select({ name: aliases.name })
    .from(aliases)
    .where(eq(aliases.worldId, worldId))
    .orderBy(desc(aliases.updatedAt))
    .limit(1);
  return alias?.name ?? null;
}

export async function createAlias(
  db: Db,
  values: { name: string; teamId: string; worldId: string },
  actor: Actor,
): Promise<Alias | null> {
  const [alias] = await db
    .insert(aliases)
    .values({ ...values, createdBy: actor.userId })
    .onConflictDoNothing()
    .returning();
  if (!alias) {
    return null;
  }
  await db.insert(aliasChanges).values(change(alias, null, alias.worldId, actor));
  return alias;
}

export async function moveAlias(
  db: Db,
  alias: Alias,
  worldId: string,
  actor: Actor,
): Promise<Alias> {
  const [[moved]] = await db.batch([
    db.update(aliases).set({ worldId }).where(eq(aliases.name, alias.name)).returning(),
    db.insert(aliasChanges).values(change(alias, alias.worldId, worldId, actor)),
  ]);
  if (!moved) {
    throw new Error(`alias ${alias.name} not found`);
  }
  return moved;
}

export async function deleteAlias(db: Db, alias: Alias, actor: Actor): Promise<void> {
  await db.batch([
    db.delete(aliases).where(eq(aliases.name, alias.name)),
    db.insert(aliasChanges).values(change(alias, alias.worldId, null, actor)),
  ]);
}

function change(alias: Alias, fromWorldId: string | null, toWorldId: string | null, actor: Actor) {
  return {
    teamId: alias.teamId,
    aliasName: alias.name,
    fromWorldId,
    toWorldId,
    changedByUser: actor.userId,
    changedByKey: actor.keyId,
  };
}

export async function aliasHistory(db: Db, teamId: string, name: string) {
  return db
    .select({
      change: aliasChanges,
      userName: users.name,
      userEmail: users.email,
      keyName: apiKeys.name,
    })
    .from(aliasChanges)
    .leftJoin(users, eq(users.id, aliasChanges.changedByUser))
    .leftJoin(apiKeys, eq(apiKeys.id, aliasChanges.changedByKey))
    .where(and(eq(aliasChanges.teamId, teamId), eq(aliasChanges.aliasName, name)))
    .orderBy(desc(aliasChanges.createdAt), desc(aliasChanges.id))
    .limit(100);
}

export type AliasHistoryEntry = Awaited<ReturnType<typeof aliasHistory>>[number];

export type MemberRemoval = "removed" | "not_member" | "last_owner";

export async function removeMember(db: Db, teamId: string, userId: string): Promise<MemberRemoval> {
  const otherOwners = db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(
      and(
        eq(memberships.teamId, teamId),
        eq(memberships.role, "owner"),
        ne(memberships.userId, userId),
      ),
    );
  const removed = await db
    .delete(memberships)
    .where(
      and(
        eq(memberships.teamId, teamId),
        eq(memberships.userId, userId),
        or(ne(memberships.role, "owner"), exists(otherOwners)),
      ),
    )
    .returning({ userId: memberships.userId });
  if (removed.length) {
    return "removed";
  }
  const [still] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.teamId, teamId), eq(memberships.userId, userId)));
  return still ? "last_owner" : "not_member";
}
