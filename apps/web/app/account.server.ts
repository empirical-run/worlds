import type { TeamMembership } from "@worlds/db";
import { redirect, type RouterContextProvider } from "react-router";

import { workerContext, type Account } from "../worker/context";

export function requireAccount(
  context: Readonly<RouterContextProvider>,
  request: Request,
): Account {
  const { account } = context.get(workerContext);
  if (account) {
    return account;
  }
  const { pathname, search } = new URL(request.url);
  throw redirect(`/account?next=${encodeURIComponent(`${pathname}${search}`)}`);
}

export function requireTeam(
  context: Readonly<RouterContextProvider>,
  request: Request,
  teamId: string,
): TeamMembership {
  const membership = requireAccount(context, request).teams.find(({ team }) => team.id === teamId);
  if (!membership) {
    throw new Response("No team with that id is visible to you.", { status: 404 });
  }
  return membership;
}
