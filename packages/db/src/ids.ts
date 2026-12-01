import { customAlphabet } from "nanoid";

const ID_PREFIXES = {
  user: "user",
  team: "team",
  apiKey: "key",
  world: "world",
  aliasChange: "change",
  invite: "invite",
} as const;

const ID_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
const ID_LENGTHS: Record<IdKind, number> = {
  user: 20,
  team: 20,
  apiKey: 20,
  world: 10,
  aliasChange: 20,
  invite: 20,
};
const randomParts = Object.fromEntries(
  Object.entries(ID_LENGTHS).map(([kind, length]) => [kind, customAlphabet(ID_ALPHABET, length)]),
) as Record<IdKind, () => string>;
const secretPart = customAlphabet(
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  40,
);

export const API_KEY_SECRET_PREFIX = "wk_live_";
const INVITE_TOKEN_PREFIX = "wi_";

export type IdKind = keyof typeof ID_PREFIXES;

export function newId(kind: IdKind): string {
  return `${ID_PREFIXES[kind]}_${randomParts[kind]()}`;
}

export function newApiKeySecret(): string {
  return `${API_KEY_SECRET_PREFIX}${secretPart()}`;
}

export function newInviteToken(): string {
  return `${INVITE_TOKEN_PREFIX}${secretPart()}`;
}

const WORLD_ID_PREFIX = `${ID_PREFIXES.world}_`;

const ALIAS_NAME_PATTERN = /^[a-z][a-z0-9]{1,29}$/;

export function aliasNameProblem(name: string): string | null {
  if (!ALIAS_NAME_PATTERN.test(name)) {
    return "name must be 2 to 30 lowercase letters and digits, starting with a letter.";
  }
  if (isWorldLabel(name)) {
    return `name can't be ${ID_LENGTHS.world} characters long, the length of a world id.`;
  }
  return null;
}

export function worldLabel(worldId: string): string {
  return worldId.slice(WORLD_ID_PREFIX.length);
}

export function isWorldLabel(label: string): boolean {
  return label.length === ID_LENGTHS.world;
}

export function worldIdFromLabel(label: string): string {
  return `${WORLD_ID_PREFIX}${label}`;
}

export function serviceHostname(label: string, service: string, domain: string): string {
  return `${label}-${service}.${domain}`;
}

export function worldHost(worldId: string, service: string, domain: string): string {
  return serviceHostname(worldLabel(worldId), service, domain);
}

export function parseServiceHost(
  hostname: string,
  domain: string,
): { label: string; service: string } | null {
  const match = new RegExp(
    `^([0-9a-z]+)-([a-z]+(?:-[a-z]+)*)\\.${domain.replaceAll(".", "\\.")}$`,
  ).exec(hostname);
  return match?.[1] && match[2] ? { label: match[1], service: match[2] } : null;
}
