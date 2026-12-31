import { z } from "zod";

// ============================================================================
// 1. TEMPVOICE 15-BUTTON & KEEP-ALIVE (PORTED FROM MURPHYTEMPVOICE)
// ============================================================================
export const TempVoiceHubSchema = z.object({
  id: z.string().min(1),
  joinChannelId: z.string().min(1),
  categoryId: z.string().default(""),
  interfaceChannelId: z.string().default(""),
  nameTemplate: z.string().max(80).default("🔊 {username}'s Room"),
  defaultUserLimit: z.number().int().min(0).max(99).default(0),
  defaultBitrate: z.number().int().min(8000).max(384000).default(64000),
});

export const TempVoiceConfigSchema = z.object({
  hubs: z.array(TempVoiceHubSchema).default([]),
  stayBotIds: z.array(z.string()).default([]),
  allowAnyBotStay: z.boolean().default(false),
  emptyGraceSeconds: z.number().int().min(0).max(300).default(15),
  createCooldownSeconds: z.number().int().min(1).max(60).default(3),
  panelTitle: z.string().max(100).default("🔊 TempVoice Control Interface"),
  panelDescription: z
    .string()
    .max(500)
    .default(
      "Gunakan 15 tombol di bawah untuk mengatur room voice sementara milikmu (nama, batas member, privasi, waiting room, trust/block, claim, dll). Room tetap terjaga selama ada bot musik/AFK whitelist di dalam."
    ),
});

// ============================================================================
// 2. 3-TRACK LEVELING, STREAKS & LEVEL POINTS ROLE SHOP (PORTED FROM MURPHYLEVEL)
// ============================================================================
export const LevelRewardSchema = z.object({
  id: z.string().min(1),
  track: z.enum(["overall", "chat", "voice"]).default("overall"),
  level: z.number().int().min(1).max(500),
  roleId: z.string().min(1),
});

export const RoleShopPackageSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(60),
  days: z.number().int().min(1).max(365),
  costPoints: z.number().int().min(1).max(10000),
});

export const LevelingConfigSchema = z.object({
  announceChannelId: z.string().default(""),
  chatXpMin: z.number().int().min(1).max(200).default(8),
  chatXpMax: z.number().int().min(1).max(200).default(15),
  chatCooldownSeconds: z.number().int().min(5).max(600).default(60),
  voiceXpPerMinute: z.number().int().min(1).max(100).default(6),
  xpMultiplier: z.number().min(0.5).max(10).default(1),
  eventName: z.string().max(80).default(""),
  eventEndsAt: z.string().nullable().default(null),
  ignoredChannelIds: z.array(z.string()).default([]),
  pointsPerLevelUp: z.number().int().min(0).max(100).default(1),
  milestoneInterval: z.number().int().min(5).max(100).default(10),
  milestoneBonusPoints: z.number().int().min(0).max(100).default(2),
  maxStackDays: z.number().int().min(7).max(365).default(60),
  anchorRoleId: z.string().default(""),
  rewards: z.array(LevelRewardSchema).default([]),
  shopPackages: z
    .array(RoleShopPackageSchema)
    .default([
      { id: "7d", label: "⏳ Paket 7 Hari", days: 7, costPoints: 20 },
      { id: "14d", label: "🗓️ Paket 14 Hari", days: 14, costPoints: 40 },
      { id: "28d", label: "🌟 Paket 28 Hari (Hemat 10 Poin!)", days: 28, costPoints: 70 },
    ]),
  enableAnimatedLevelUpGif: z.boolean().default(true),
  enableVoicePairStreaks: z.boolean().default(true),
});

// ============================================================================
// 3. MUSIC & 24/7 RADIO — 100% FREE USER, CUSTOM SERVER & PERSONAL PREFIX
// ============================================================================
export const MusicConfigSchema = z.object({
  defaultPrefix: z.string().min(1).max(8).default("m!"),
  allowPersonalPrefix: z.boolean().default(true),
  allowCustomProfileTrigger: z.boolean().default(true),
  defaultVolume: z.number().int().min(1).max(150).default(80),
  enable247Default: z.boolean().default(false),
  enableAutoplayDefault: z.boolean().default(false),
  djRoleId: z.string().default(""),
  defaultRadioName: z.string().max(40).default("Merra Radio"),
  maxQueueLength: z.number().int().min(10).max(1000).default(250),
});

export const Phase3ConfigSchema = z.object({
  tempvoice: TempVoiceConfigSchema.default({}),
  leveling: LevelingConfigSchema.default({}),
  music: MusicConfigSchema.default({}),
});

export type TempVoiceHub = z.infer<typeof TempVoiceHubSchema>;
export type TempVoiceConfig = z.infer<typeof TempVoiceConfigSchema>;
export type LevelReward = z.infer<typeof LevelRewardSchema>;
export type RoleShopPackage = z.infer<typeof RoleShopPackageSchema>;
export type LevelingConfig = z.infer<typeof LevelingConfigSchema>;
export type MusicConfig = z.infer<typeof MusicConfigSchema>;
export type Phase3Config = z.infer<typeof Phase3ConfigSchema>;

export function createDefaultPhase3Config(): Phase3Config {
  return Phase3ConfigSchema.parse({});
}
