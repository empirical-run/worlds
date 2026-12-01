import { and, desc, eq, gt, isNull } from "drizzle-orm";

import type { Db } from "./accounts";
import { sha256 } from "./crypto";
import { newInviteToken } from "./ids";
import { invites, memberships, teams, type Invite, type Team } from "./schema";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function active(now = new Date()) {
  return and(isNull(invites.revokedAt), gt(invites.expiresAt, now));
}

export async function createInvite(
  db: Db,
  teamId: string,
  createdBy: string,
): Promise<{ invite: Invite; token: string }> {
  const token = newInviteToken();
  const [invite] = await db
    .insert(invites)
    .values({
      teamId,
      createdBy,
      tokenHash: await sha256(token),
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    })
    .returning();
  if (!invite) {
    throw new Error("invite insert returned no row");
  }
  return { invite, token };
}

export async function listInvites(db: Db, teamId: string): Promise<Invite[]> {
  return db
    .select()
    .from(invites)
    .where(and(eq(invites.teamId, teamId), active()))
    .orderBy(desc(invites.createdAt));
}

export async function revokeInvite(db: Db, teamId: string, inviteId: string): Promise<boolean> {
  const revoked = await db
    .update(invites)
    .set({ revokedAt: new Date() })
    .where(and(eq(invites.id, inviteId), eq(invites.teamId, teamId), active()))
    .returning({ id: invites.id });
  return revoked.length > 0;
}

export async function inviteForToken(
  db: Db,
  token: string,
): Promise<{ invite: Invite; team: Team } | null> {
  const [found] = await db
    .select({ invite: invites, team: teams })
    .from(invites)
    .innerJoin(teams, eq(teams.id, invites.teamId))
    .where(and(eq(invites.tokenHash, await sha256(token)), active()))
    .limit(1);
  return found ?? null;
}

export async function joinTeam(db: Db, teamId: string, userId: string): Promise<void> {
  await db
    .insert(memberships)
    .values({ teamId, userId, role: "member" })
    .onConflictDoNothing({ target: [memberships.teamId, memberships.userId] });
}
