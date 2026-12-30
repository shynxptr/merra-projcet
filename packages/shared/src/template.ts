import { z } from "zod";

export const HexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Must be a valid 6-digit hex color (e.g. #5865F2)");

export const MessageButtonSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(80),
  style: z.enum(["primary", "secondary", "success", "danger", "link"]),
  url: z.string().optional(),
  customId: z.string().optional(),
  emojiSlot: z.string().optional(),
  rawEmoji: z.string().optional(),
});

export const MessageSelectOptionSchema = z.object({
  label: z.string().min(1).max(100),
  value: z.string().min(1).max(100),
  description: z.string().max(100).optional(),
  emojiSlot: z.string().optional(),
  rawEmoji: z.string().optional(),
});

export const MessageBlockSchema = z.discriminatedUnion("type", [
  z.object({
    id: z.string(),
    type: z.literal("banner"),
    source: z.enum(["canvas_card", "asset", "url"]),
    cardId: z.string().optional(),
    assetId: z.string().optional(),
    url: z.string().optional(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("eyebrow"),
    content: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("heading"),
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
    emojiSlot: z.string().optional(),
    content: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("text"),
    content: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("quote"),
    content: z.string(),
  }),
  z.object({
    id: z.string(),
    type: z.literal("separator"),
    divider: z.boolean().default(true),
    spacing: z.enum(["small", "large"]).default("small"),
  }),
  z.object({
    id: z.string(),
    type: z.literal("buttons"),
    items: z.array(MessageButtonSchema).max(5),
  }),
  z.object({
    id: z.string(),
    type: z.literal("select"),
    customId: z.string().min(1),
    placeholder: z.string().max(150),
    minValues: z.number().int().min(1).max(25).default(1),
    maxValues: z.number().int().min(1).max(25).default(1),
    options: z.array(MessageSelectOptionSchema).max(25),
  }),
  z.object({
    id: z.string(),
    type: z.literal("footer"),
    content: z.string(),
  }),
]);

export const MessageTemplateSchema = z.object({
  id: z.string().min(1),
  moduleId: z.string().min(1),
  name: z.string().min(1),
  mode: z.enum(["components_v2", "embed"]).default("components_v2"),
  accentColor: HexColorSchema.default("#7C83FD"),
  blocks: z.array(MessageBlockSchema).default([]),
});

export type MessageButton = z.infer<typeof MessageButtonSchema>;
export type MessageBlock = z.infer<typeof MessageBlockSchema>;
export type MessageTemplate = z.infer<typeof MessageTemplateSchema>;

export const SAMPLE_VARIABLES: Record<string, string> = {
  user: "@merra_member",
  username: "merra_member",
  display_name: "Merra Member",
  user_id: "123456789012345678",
  server_name: "Your Server",
  member_count: "373",
  boost_count: "3",
  boost_level: "1",
  date: "December 27, 2026",
  time: "10:17 PM",
  account_age: "a year ago",
  case_id: "#4",
  moderator: "@moderator",
  reason: "No reason provided.",
  level: "12",
  xp: "4,250",
};

export function interpolateTemplate(
  input: string,
  variables: Record<string, string | number | undefined>
): string {
  // 1. Smart Randomizer: {random:Option A|Option B|Option C}
  const withRandom = input.replace(/\{random:([^}]+)\}/g, (_m, choices: string) => {
    const parts = choices
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return "";
    return parts[Math.floor(Math.random() * parts.length)];
  });

  // 2. Standard {variable} interpolation
  return withRandom.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    const val = variables[key];
    return val !== undefined ? String(val) : match;
  });
}

export function createNeutralWelcomeTemplate(): MessageTemplate {
  return {
    id: "welcome.join",
    moduleId: "welcome",
    name: "Welcome Member Join",
    mode: "components_v2",
    accentColor: "#7C83FD",
    blocks: [
      {
        id: "blk-banner",
        type: "banner",
        source: "canvas_card",
        cardId: "welcome.join",
      },
      {
        id: "blk-eyebrow",
        type: "eyebrow",
        content: "{server_name} · Member Join",
      },
      {
        id: "blk-heading",
        type: "heading",
        level: 2,
        content: "Welcome!",
      },
      {
        id: "blk-intro",
        type: "text",
        content: "Hello {user}, welcome to **{server_name}**!",
      },
      {
        id: "blk-quote",
        type: "quote",
        content: "Make yourself at home and check out the channels below.",
      },
      {
        id: "blk-sep-1",
        type: "separator",
        divider: true,
        spacing: "small",
      },
      {
        id: "blk-meta",
        type: "text",
        content:
          "**Member:** {user}\n**Member #:** #{member_count}\n**Joined:** {date}\n**Account Created:** {account_age}",
      },
      {
        id: "blk-footer",
        type: "footer",
        content: "{server_name} · {date} {time}",
      },
    ],
  };
}
