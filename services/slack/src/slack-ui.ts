import type { createServer } from "@emulators/core";
import {
  getSlackStore,
  type SlackFile,
  type SlackMessage,
  type SlackStore,
} from "@emulators/slack";

import { workingThreads } from "./agent-status";
import type { SlackWorldState } from "./contract";

type SlackServer = ReturnType<typeof createServer>;

const USER_SCOPES = [
  "chat:write",
  "channels:read",
  "channels:write",
  "channels:history",
  "groups:read",
  "groups:history",
  "users:read",
  "reactions:write",
  "reactions:read",
  "files:read",
  "files:write",
];

const VISIBLE_SUBTYPES = new Set(["file_share", "bot_message", "thread_broadcast", "me_message"]);

type UiMessage = SlackWorldState["messages"][number];

type UiFile = UiMessage["files"][number];

type UiImage = UiMessage["images"][number];

function toUiFile(file: Pick<SlackFile, "file_id" | "name" | "mimetype" | "size">): UiFile {
  return { id: file.file_id, name: file.name, mimetype: file.mimetype, size: file.size };
}

function blockImages(blocks: SlackMessage["blocks"]): UiImage[] {
  return (blocks ?? []).flatMap((block): UiImage[] => {
    if (block.type !== "image") {
      return [];
    }
    const slackFile = block.slack_file as { id?: string; url?: string } | undefined;
    const alt = typeof block.alt_text === "string" ? block.alt_text : "";
    if (slackFile?.id) {
      return [{ file_id: slackFile.id, alt }];
    }
    const url = typeof block.image_url === "string" ? block.image_url : slackFile?.url;
    return url ? [{ url, alt }] : [];
  });
}

type UiBlock = UiMessage["blocks"][number];

type UiAttachment = UiMessage["attachments"][number];

type Loose = Record<string, unknown>;

const NAMED_COLORS: Record<string, string> = {
  good: "#2eb67d",
  warning: "#ecb22e",
  danger: "#e01e5a",
};

function isLoose(value: unknown): value is Loose {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function looseList(value: unknown): Loose[] {
  return Array.isArray(value) ? value.filter(isLoose) : [];
}

function textOf(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  return isLoose(value) && typeof value.text === "string" ? value.text : "";
}

function richTextElement(element: Loose): string {
  switch (element.type) {
    case "link":
      return typeof element.text === "string"
        ? `<${String(element.url)}|${element.text}>`
        : `<${String(element.url)}>`;
    case "user":
      return `<@${String(element.user_id)}>`;
    case "channel":
      return `<#${String(element.channel_id)}>`;
    case "emoji":
      return `:${String(element.name)}:`;
    default:
      return textOf(element);
  }
}

function richText(block: Loose): string {
  return looseList(block.elements)
    .map((section) => looseList(section.elements).map(richTextElement).join(""))
    .join("\n");
}

function tableCell(cell: Loose): string {
  return cell.type === "rich_text" ? richText(cell) : textOf(cell);
}

function toUiBlock(block: Loose): UiBlock[] {
  switch (block.type) {
    case "section": {
      const text = textOf(block.text);
      const fields = looseList(block.fields).map(textOf);
      return text || fields.length ? [{ type: "section", text, fields }] : [];
    }
    case "rich_text": {
      const text = richText(block);
      return text ? [{ type: "section", text, fields: [] }] : [];
    }
    case "context": {
      const elements = looseList(block.elements).map(textOf).filter(Boolean);
      return elements.length ? [{ type: "context", elements }] : [];
    }
    case "header":
      return [{ type: "header", text: textOf(block.text) }];
    case "divider":
      return [{ type: "divider" }];
    case "actions":
      return [
        {
          type: "actions",
          buttons: looseList(block.elements)
            .filter((element) => element.type === "button")
            .map((button) => ({
              text: textOf(button.text),
              url: typeof button.url === "string" ? button.url : undefined,
            })),
        },
      ];
    case "table":
      return [
        {
          type: "table",
          rows: (Array.isArray(block.rows) ? block.rows : []).map((row) =>
            looseList(row).map(tableCell),
          ),
        },
      ];
    default:
      return [];
  }
}

function toUiBlocks(blocks: unknown): UiBlock[] {
  return looseList(blocks).flatMap(toUiBlock);
}

function barColor(color: unknown): string | null {
  if (typeof color !== "string") {
    return null;
  }
  if (NAMED_COLORS[color]) {
    return NAMED_COLORS[color];
  }
  const hex = color.replace(/^#/, "");
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex}` : null;
}

function legacyAttachmentBlocks(attachment: Loose): UiBlock[] {
  const text = [attachment.pretext, attachment.title, attachment.text]
    .filter((part): part is string => typeof part === "string" && part.length > 0)
    .join("\n");
  const fields = looseList(attachment.fields).map(
    (field) => `*${textOf(field.title)}*\n${textOf(field.value)}`,
  );
  return text || fields.length ? [{ type: "section", text, fields }] : [];
}

function toUiAttachment(attachment: Loose): UiAttachment[] {
  const blocks = [...legacyAttachmentBlocks(attachment), ...toUiBlocks(attachment.blocks)];
  return blocks.length ? [{ color: barColor(attachment.color), blocks }] : [];
}

function toUiMessage(message: SlackMessage): UiMessage {
  return {
    ts: message.ts,
    thread_ts: message.thread_ts,
    user: message.user,
    text: message.text,
    reply_count: message.reply_count ?? 0,
    reply_users: message.reply_users ?? [],
    reactions: message.reactions ?? [],
    bot_name: message.bot_profile?.name ?? message.username,
    edited: Boolean(message.edited),
    files: (message.files ?? []).map(toUiFile),
    images: blockImages(message.blocks),
    blocks: toUiBlocks(message.blocks),
    attachments: looseList(message.attachments).flatMap(toUiAttachment),
  };
}

export function worldState(slack: SlackServer, channelId: string | null): SlackWorldState {
  const store = getSlackStore(slack.store);
  const team = store.teams.all()[0];
  if (!team) {
    throw new Error("slack: the world has no team");
  }
  const users = store.users
    .all()
    .filter((user) => !user.deleted)
    .map((user) => ({
      id: user.user_id,
      name: user.name,
      real_name: user.real_name || user.profile.real_name || user.name,
      is_bot: user.is_bot,
      has_token: store.tokens
        .all()
        .some((token) => token.token_type === "user" && token.user_id === user.user_id),
    }));
  const channels = store.channels
    .all()
    .filter((channel) => !channel.is_archived && !channel.is_im && !channel.is_mpim)
    .map((channel) => ({
      id: channel.channel_id,
      name: channel.name,
      is_private: channel.is_private,
      topic: channel.topic?.value ?? "",
      members: channel.members ?? [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const messages = channelId
    ? store.messages
        .all()
        .filter(
          (message) =>
            message.channel_id === channelId &&
            (!message.subtype || VISIBLE_SUBTYPES.has(message.subtype)),
        )
        .sort((a, b) => Number(a.ts) - Number(b.ts))
        .map(toUiMessage)
    : [];
  return {
    team: { id: team.team_id, name: team.name },
    users,
    channels,
    messages,
    agent_statuses: channelId ? workingThreads(slack.store, channelId) : [],
  };
}

export function findHuman(slack: SlackServer, ref: string): string | null {
  const user = getSlackStore(slack.store)
    .users.all()
    .find((candidate) => candidate.user_id === ref || candidate.name === ref);
  return user && !user.is_bot && !user.deleted ? user.user_id : null;
}

export function userToken(slack: SlackServer, userId: string): string | null {
  const store = getSlackStore(slack.store);
  const user = store.users.findOneBy("user_id", userId);
  if (!user || user.is_bot || user.deleted) {
    return null;
  }
  const existing = store.tokens
    .all()
    .find((token) => token.token_type === "user" && token.user_id === userId);
  if (existing) {
    return existing.token;
  }
  const token = `xoxp-worlds-${crypto.randomUUID()}`;
  store.tokens.insert({
    token,
    token_type: "user",
    team_id: user.team_id,
    user_id: userId,
    scopes: USER_SCOPES,
  });
  return token;
}

export function fileContent(store: SlackStore, fileId: string): Response | null {
  const file = store.files.findOneBy("file_id", fileId);
  if (!file || file.deleted) {
    return null;
  }
  const bytes = Uint8Array.from(atob(file.content_base64 ?? ""), (char) => char.charCodeAt(0));
  return new Response(bytes, {
    headers: {
      "content-type": file.mimetype || "application/octet-stream",
      "cache-control": "private, max-age=3600",
    },
  });
}
