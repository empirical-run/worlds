import type { Db, TeamMembership, User } from "@worlds/db";
import { createContext } from "react-router";

import type { Env } from "./env";

export type Account = { user: User; teams: TeamMembership[] };

export type WorkerContext = { env: Env; db: Db; account: Account | null };

export const workerContext = createContext<WorkerContext>();
