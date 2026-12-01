import { z } from "@hono/zod-openapi";
import { aliasNameProblem, API_KEY_NAME_MAX, TEAM_NAME_MAX, WORLD_NAME_MAX } from "@worlds/db";
import {
  WorldServicesCreatedSchema,
  WorldServiceSpecsSchema,
  WorldServicesSchema,
  WorldServiceStatesSchema,
} from "@worlds/services";

const Role = z.enum(["owner", "member"]);

function name(max: number) {
  return z
    .string({ error: "name is required." })
    .trim()
    .min(1, { error: "name can't be empty." })
    .max(max, { error: `name can be at most ${max} characters.` });
}

export const TeamSchema = z
  .object({
    id: z.string().openapi({ example: "team_k2v9x0q1m4s7d8f3a6b5" }),
    name: z.string().openapi({ example: "Empirical" }),
    role: Role.nullable().openapi({
      description:
        "Your role in the team. null when the request is authenticated with an API key, which belongs to the team rather than a person.",
    }),
    created_at: z.iso.datetime(),
    updated_at: z.iso.datetime(),
  })
  .openapi("Team", { description: "A team. Worlds and API keys belong to a team." });

export const MemberSchema = z
  .object({
    id: z.string().openapi({ example: "user_p0r7w2c9n5h1j4k8l3m6" }),
    email: z.email(),
    name: z.string().nullable(),
    role: Role,
  })
  .openapi("Member", { description: "A person in a team." });

export const MemberParamsSchema = z.object({
  userId: z
    .string()
    .openapi({ param: { name: "userId", in: "path" }, example: "user_p0r7w2c9n5h1j4k8l3m6" }),
});

export const TeamDetailSchema = TeamSchema.extend({ members: z.array(MemberSchema) }).openapi(
  "TeamDetail",
  { description: "A team with its members." },
);

export const TeamListSchema = z
  .object({ teams: z.array(TeamSchema) })
  .openapi("TeamList", { description: "The teams you can see." });

export const TeamCreateSchema = z
  .object({ name: name(TEAM_NAME_MAX).openapi({ example: "Empirical" }) })
  .openapi("TeamCreate", { description: "A new team. You are its owner." });

export const TeamUpdateSchema = z
  .object({ name: name(TEAM_NAME_MAX).openapi({ example: "Empirical" }) })
  .openapi("TeamUpdate", { description: "New values for a team." });

export const ApiKeySchema = z
  .object({
    id: z.string().openapi({ example: "key_w2rh3pmnhl1pe2wjxgqs" }),
    name: z.string().openapi({ example: "CI" }),
    prefix: z.string().openapi({
      description: "The first characters of the secret, to tell keys apart.",
      example: "wk_live_4fQ9zT",
    }),
    created_by: z
      .string()
      .nullable()
      .openapi({ description: "Id of the user who created the key." }),
    created_at: z.iso.datetime(),
    updated_at: z.iso.datetime(),
    last_used_at: z.iso.datetime().nullable(),
  })
  .openapi("ApiKey", {
    description: "An API key. The secret itself is shown only when the key is created.",
  });

export const ApiKeyListSchema = z
  .object({ api_keys: z.array(ApiKeySchema) })
  .openapi("ApiKeyList", { description: "The team's API keys, without their secrets." });

export const ApiKeyCreateSchema = z
  .object({ name: name(API_KEY_NAME_MAX).openapi({ example: "CI" }) })
  .openapi("ApiKeyCreate", { description: "A new API key." });

export const ApiKeyCreatedSchema = ApiKeySchema.extend({
  secret: z.string().openapi({
    description: "The key itself. Shown only in this response.",
    example: "wk_live_4fQ9zTb1Lx7mKc2RyV8nHs0dWq5ePj3uGa6oNi9E",
  }),
}).openapi("ApiKeyCreated", { description: "A new API key with its secret." });

export const InviteSchema = z
  .object({
    id: z.string().openapi({ example: "invite_p0r7w2c9n5h1j4k8l3m6" }),
    team_id: z.string().openapi({ example: "team_k2v9x0q1m4s7d8f3a6b5" }),
    created_by: z
      .string()
      .nullable()
      .openapi({ description: "Id of the user who created the invite." }),
    expires_at: z.iso.datetime(),
    created_at: z.iso.datetime(),
  })
  .openapi("Invite", {
    description:
      "An invite link to a team. Anyone signed in who opens it before it expires joins the team as a member. The link is shown only when the invite is created.",
  });

export const InviteListSchema = z
  .object({ invites: z.array(InviteSchema) })
  .openapi("InviteList", { description: "The team's open invites, newest first." });

export const InviteCreatedSchema = InviteSchema.extend({
  token: z.string().openapi({
    description: "The invite's secret. Shown only in this response.",
    example: "wi_4fQ9zTb1Lx7mKc2RyV8nHs0dWq5ePj3uGa6oNi9E",
  }),
  url: z.url().openapi({
    description: "The link to share. Shown only in this response.",
    example: "https://makeworlds.dev/invite/wi_4fQ9zTb1Lx7mKc2RyV8nHs0dWq5ePj3uGa6oNi9E",
  }),
}).openapi("InviteCreated", { description: "A new invite with its link." });

const InviteTeamSchema = z
  .object({
    id: z.string().openapi({ example: "team_k2v9x0q1m4s7d8f3a6b5" }),
    name: z.string().openapi({ example: "Empirical" }),
  })
  .openapi("InviteTeam", { description: "The team an invite joins, as its link shows it." });

export const InviteDetailsSchema = z
  .object({
    team: InviteTeamSchema,
    expires_at: z.iso.datetime(),
    member: z.boolean().openapi({ description: "Whether you are already in the team." }),
  })
  .openapi("InviteDetails", { description: "The team an invite link joins." });

export const InviteParamsSchema = z.object({
  inviteId: z.string().openapi({
    param: { name: "inviteId", in: "path" },
    example: "invite_p0r7w2c9n5h1j4k8l3m6",
  }),
});

export const InviteTokenParamsSchema = z.object({
  token: z.string().openapi({
    param: { name: "token", in: "path" },
    example: "wi_4fQ9zTb1Lx7mKc2RyV8nHs0dWq5ePj3uGa6oNi9E",
  }),
});

export const WorldSchema = z
  .object({
    id: z.string().openapi({ example: "world_k2v9x0q1m4" }),
    name: z.string().openapi({ example: "Thread routing eval" }),
    team_id: z.string().openapi({ example: "team_k2v9x0q1m4s7d8f3a6b5" }),
    created_by: z.string().nullable().openapi({
      description: "Id of the user who created the world. null when an API key created it.",
    }),
    aliases: z.array(z.string()).openapi({
      description: "Names of the aliases pointing at this world.",
      example: ["staging"],
    }),
    services: WorldServicesSchema,
    created_at: z.iso.datetime(),
    updated_at: z.iso.datetime(),
  })
  .openapi("World", {
    description: "A world: private copies of the services your app talks to, with their URLs.",
  });

export const WorldListSchema = z
  .object({ worlds: z.array(WorldSchema) })
  .openapi("WorldList", { description: "The worlds you can see." });

export const WorldCreatedSchema = WorldSchema.extend({
  services: WorldServicesCreatedSchema,
}).openapi("WorldCreated", {
  description: "A new world, with each service's URLs and effective spec.",
});

export const WorldSpecSchema = z
  .object({ services: WorldServiceStatesSchema })
  .openapi("WorldSpec", {
    description: "The spec of each service the world has. Add a name and it is a WorldCreate.",
  });

export const WorldCreateSchema = z
  .object({
    name: name(WORLD_NAME_MAX).openapi({ example: "Thread routing eval" }),
    services: WorldServiceSpecsSchema,
  })
  .openapi("WorldCreate", {
    description: "A new world. Give a spec for each service it should have.",
  });

const aliasName = z
  .string({ error: "name is required." })
  .refine((value) => aliasNameProblem(value) === null, {
    error: (issue) => aliasNameProblem(String(issue.input)) ?? "Invalid name.",
  })
  .openapi({
    description:
      "2 to 30 lowercase letters and digits, starting with a letter, and not 10 characters long. Aliases share one namespace across all teams.",
    example: "staging",
  });

const worldId = z
  .string({ error: "world_id is required." })
  .min(1, { error: "world_id can't be empty." })
  .openapi({ example: "world_k2v9x0q1m4" });

export const AliasSchema = z
  .object({
    name: z.string().openapi({ example: "staging" }),
    team_id: z.string().openapi({ example: "team_k2v9x0q1m4s7d8f3a6b5" }),
    world_id: z.string().openapi({
      description: "The world the alias points at.",
      example: "world_k2v9x0q1m4",
    }),
    created_by: z.string().nullable().openapi({
      description: "Id of the user who created the alias. null when an API key created it.",
    }),
    services: WorldServicesSchema.openapi({
      description: "The services of the world it points at, with their URLs on the alias's hosts.",
    }),
    created_at: z.iso.datetime(),
    updated_at: z.iso.datetime().openapi({ description: "When the alias last moved." }),
  })
  .openapi("Alias", {
    description:
      "A fixed name for a world's hosts, like https://staging-slack.makeworlds.dev. Move it to another world and the same URLs serve that world. The URLs are those of the world's services, on the alias's hosts.",
  });

export const AliasListSchema = z
  .object({ aliases: z.array(AliasSchema) })
  .openapi("AliasList", { description: "The aliases in the teams you can see." });

export const AliasChangeSchema = z
  .object({
    id: z.string().openapi({ example: "change_r4m8x2c9n5h1j4k8l3m6" }),
    from_world_id: z.string().nullable().openapi({
      description: "The world the alias pointed at before. null when the change created it.",
    }),
    to_world_id: z.string().nullable().openapi({
      description: "The world the alias points at after. null when the change deleted it.",
    }),
    changed_by: z
      .object({
        type: z.enum(["user", "api_key"]),
        id: z.string(),
        name: z.string(),
      })
      .nullable()
      .openapi("AliasChangeActor", {
        description: "Who made the change. null when that user or key no longer exists.",
      }),
    created_at: z.iso.datetime(),
  })
  .openapi("AliasChange", { description: "One change to an alias: created, moved or deleted." });

export const AliasDetailSchema = AliasSchema.extend({
  changes: z.array(AliasChangeSchema).openapi({
    description:
      "The alias's changes, newest first, up to 100. Includes changes from before an earlier delete of the same name in this team.",
  }),
}).openapi("AliasDetail", { description: "An alias with its change history." });

export const AliasCreateSchema = z
  .object({ name: aliasName, world_id: worldId })
  .openapi("AliasCreate", { description: "A new alias, pointing at a world." });

export const AliasUpdateSchema = z
  .object({ world_id: worldId })
  .openapi("AliasUpdate", { description: "The world to move the alias to." });

export const AliasParamsSchema = z.object({
  name: z.string().openapi({ param: { name: "name", in: "path" }, example: "staging" }),
});

export const WorldParamsSchema = z.object({
  worldId: z
    .string()
    .openapi({ param: { name: "worldId", in: "path" }, example: "world_k2v9x0q1m4" }),
});

export const TeamHeaderSchema = z.object({
  "x-team-id": z
    .string()
    .optional()
    .openapi({
      param: {
        name: "x-team-id",
        in: "header",
        description:
          "The team the request acts in. Required when signed in. An API key acts in its own team, so it can leave this out; if sent, it must be the key's team.",
      },
      example: "team_k2v9x0q1m4s7d8f3a6b5",
    }),
});

export const ApiKeyParamsSchema = z.object({
  keyId: z
    .string()
    .openapi({ param: { name: "keyId", in: "path" }, example: "key_w2rh3pmnhl1pe2wjxgqs" }),
});
