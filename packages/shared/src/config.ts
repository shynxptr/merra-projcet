import { z } from "zod";
import { HexColorSchema, MessageTemplateSchema, createNeutralWelcomeTemplate } from "./template.js";
import { CardDesignSchema, createNeutralWelcomeCard } from "./canvas.js";
import { EmojiBindingSchema } from "./assets.js";
import { MODULE_CATALOG } from "./modules.js";
import { PlanTierSchema } from "./plans.js";
import { Phase2ConfigSchema, createDefaultPhase2Config } from "./phase2.js";
import { Phase3ConfigSchema, createDefaultPhase3Config } from "./phase3.js";
import { Phase4ConfigSchema, createDefaultPhase4Config } from "./phase4.js";

export const BrandConfigSchema = z.object({
  serverName: z.string().default("My Server"),
  tagline: z.string().default("Powered by Project Merra"),
  logoAssetId: z.string().nullable().default(null),
  primaryColor: HexColorSchema.default("#7C83FD"),
  secondaryColor: HexColorSchema.default("#34D399"),
  dangerColor: HexColorSchema.default("#F43F5E"),
  surfaceColor: HexColorSchema.default("#11131A"),
});

export const ModuleSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  channelIds: z.record(z.string(), z.string()).default({}),
  roleIds: z.record(z.string(), z.string()).default({}),
  options: z.record(z.string(), z.unknown()).default({}),
});

export const MountedPanelSchema = z.object({
  id: z.string(),
  moduleId: z.string(),
  templateId: z.string(),
  channelId: z.string(),
  messageId: z.string(),
  updatedAt: z.string(),
});

export const PresenceActivitySchema = z.object({
  type: z.enum(["playing", "watching", "listening", "competing", "custom"]).default("watching"),
  text: z.string().min(1).max(128).default("{member_count} members"),
});

export const PresenceConfigSchema = z.object({
  status: z.enum(["online", "idle", "dnd", "invisible"]).default("online"),
  rotateSeconds: z.number().int().min(15).max(3600).default(45),
  activities: z.array(PresenceActivitySchema).max(10).default([
    { type: "watching", text: "{server_name} · {member_count} members" },
  ]),
});

export const CustomResponderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(64),
  trigger: z.string().min(1).max(100),
  matchMode: z.enum(["exact", "contains", "starts_with"]).default("exact"),
  templateId: z.string().min(1),
  enabled: z.boolean().default(true),
  replyToMessage: z.boolean().default(true),
  autoDeleteSeconds: z.number().int().min(0).max(3600).default(0),
  cooldownSeconds: z.number().int().min(0).max(3600).default(5),
  allowedChannelIds: z.array(z.string()).default([]),
});

export const StatsCounterSchema = z.object({
  id: z.string().min(1),
  channelId: z.string().default(""),
  format: z.string().min(1).max(100).default("👥 Members: {member_count}"),
  enabled: z.boolean().default(true),
});

export const ErrorAlertConfigSchema = z.object({
  enabled: z.boolean().default(false),
  channelId: z.string().default(""),
  dmOwner: z.boolean().default(true),
});

export const ScheduledPostSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  templateId: z.string().min(1),
  channelId: z.string().default(""),
  scheduleType: z.enum(["once", "interval"]).default("interval"),
  runAt: z.string().optional(), // ISO timestamp for "once"
  intervalMinutes: z.number().int().min(5).max(43200).default(1440),
  enabled: z.boolean().default(false),
  lastRunAt: z.string().nullable().default(null),
});

export const CopywritingConfigSchema = z.object({
  moduleDisabled: z
    .string()
    .default("Module **{module}** is currently disabled in the dashboard."),
  genericError: z
    .string()
    .default("Something went wrong while processing that action."),
  noPermission: z.string().default("You don't have permission to use this."),
  cooldownActive: z.string().default("Please wait a moment before trying again."),
  welcomeTestSent: z.string().default("Sent a live preview of your Welcome template!"),
});

export const TeamAccessMemberSchema = z.object({
  userId: z.string().min(1),
  label: z.string().min(1).max(64),
  role: z.enum(["admin", "designer"]).default("designer"),
});

export const IncomingWebhookSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(64),
  token: z.string().min(8),
  templateId: z.string().min(1),
  channelId: z.string().default(""),
  enabled: z.boolean().default(true),
});

export const GuildConfigSchema = z.object({
  guildId: z.string(),
  plan: PlanTierSchema.default("unlimited"),
  brand: BrandConfigSchema,
  presence: PresenceConfigSchema.default({
    status: "online",
    rotateSeconds: 45,
    activities: [{ type: "watching", text: "{server_name} · {member_count} members" }],
  }),
  modules: z.record(z.string(), ModuleSettingsSchema),
  templates: z.record(z.string(), MessageTemplateSchema),
  cards: z.record(z.string(), CardDesignSchema),
  emojis: z.record(z.string(), EmojiBindingSchema),
  panels: z.record(z.string(), MountedPanelSchema).default({}),
  responders: z.array(CustomResponderSchema).default([]),
  scheduledPosts: z.array(ScheduledPostSchema).default([]),
  webhooks: z.array(IncomingWebhookSchema).default([]),
  teamAccess: z.array(TeamAccessMemberSchema).default([]),
  customVariables: z.record(z.string(), z.string()).default({}),
  statsCounters: z.array(StatsCounterSchema).default([]),
  errorAlert: ErrorAlertConfigSchema.default({
    enabled: false,
    channelId: "",
    dmOwner: true,
  }),
  copywriting: CopywritingConfigSchema.default({
    moduleDisabled: "Module **{module}** is currently disabled in the dashboard.",
    genericError: "Something went wrong while processing that action.",
    noPermission: "You don't have permission to use this.",
    cooldownActive: "Please wait a moment before trying again.",
    welcomeTestSent: "Sent a live preview of your Welcome template!",
  }),
  phase2: Phase2ConfigSchema.default(() => createDefaultPhase2Config()),
  phase3: Phase3ConfigSchema.default(() => createDefaultPhase3Config()),
  phase4: Phase4ConfigSchema.default(() => createDefaultPhase4Config()),
  updatedAt: z.string(),
});

export type StatsCounter = z.infer<typeof StatsCounterSchema>;
export type ErrorAlertConfig = z.infer<typeof ErrorAlertConfigSchema>;
export type TeamAccessMember = z.infer<typeof TeamAccessMemberSchema>;
export type IncomingWebhook = z.infer<typeof IncomingWebhookSchema>;
export type CustomResponder = z.infer<typeof CustomResponderSchema>;
export type ScheduledPost = z.infer<typeof ScheduledPostSchema>;
export type CopywritingConfig = z.infer<typeof CopywritingConfigSchema>;
export type BrandConfig = z.infer<typeof BrandConfigSchema>;
export type ModuleSettings = z.infer<typeof ModuleSettingsSchema>;
export type MountedPanel = z.infer<typeof MountedPanelSchema>;
export type PresenceActivity = z.infer<typeof PresenceActivitySchema>;
export type PresenceConfig = z.infer<typeof PresenceConfigSchema>;
export type GuildConfig = z.infer<typeof GuildConfigSchema>;

export function createDefaultGuildConfig(guildId: string, serverName = "My Server"): GuildConfig {
  const modules: Record<string, ModuleSettings> = {};
  for (const item of MODULE_CATALOG) {
    modules[item.id] = {
      enabled: item.defaultEnabled,
      channelIds: {},
      roleIds: {},
      options: {},
    };
  }

  const welcomeTemplate = createNeutralWelcomeTemplate();
  const welcomeCard = createNeutralWelcomeCard();

  return {
    guildId,
    plan: "unlimited",
    brand: {
      serverName,
      tagline: "Fully Customized Discord Studio",
      logoAssetId: null,
      primaryColor: "#7C83FD",
      secondaryColor: "#34D399",
      dangerColor: "#F43F5E",
      surfaceColor: "#11131A",
    },
    presence: {
      status: "online",
      rotateSeconds: 45,
      activities: [{ type: "watching", text: "{server_name} · {member_count} members" }],
    },
    modules,
    templates: {
      [welcomeTemplate.id]: welcomeTemplate,
    },
    cards: {
      [welcomeCard.id]: welcomeCard,
    },
    emojis: {},
    panels: {},
    responders: [],
    scheduledPosts: [],
    webhooks: [],
    teamAccess: [],
    customVariables: {},
    statsCounters: [],
    errorAlert: {
      enabled: false,
      channelId: "",
      dmOwner: true,
    },
    copywriting: {
      moduleDisabled: "Module **{module}** is currently disabled in the dashboard.",
      genericError: "Something went wrong while processing that action.",
      noPermission: "You don't have permission to use this.",
      cooldownActive: "Please wait a moment before trying again.",
      welcomeTestSent: "Sent a live preview of your Welcome template!",
    },
    phase2: createDefaultPhase2Config(),
    phase3: createDefaultPhase3Config(),
    phase4: createDefaultPhase4Config(),
    updatedAt: new Date().toISOString(),
  };
}
