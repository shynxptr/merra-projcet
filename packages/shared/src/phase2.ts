import { z } from "zod";
import { HexColorSchema } from "./template.js";

// ============================================================================
// 1. ROLE HUB & CHANNEL OPT-IN
// ============================================================================
export const RoleHubItemSchema = z.object({
  id: z.string().min(1),
  roleId: z.string().default(""),
  label: z.string().min(1).max(80),
  description: z.string().max(120).default(""),
  emojiSlot: z.string().optional(),
  rawEmoji: z.string().default("✨"),
  requiredRoleId: z.string().default(""),
  requiredRoleHint: z.string().max(100).default(""),
  isPingRole: z.boolean().default(false),
});

export const RoleHubGroupSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(80),
  description: z.string().max(200).default(""),
  mode: z.enum(["multi_select", "single_select", "buttons"]).default("multi_select"),
  category: z.string().default("General"),
  items: z.array(RoleHubItemSchema).default([]),
});

export const ChannelOptInItemSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(80),
  description: z.string().max(120).default(""),
  roleId: z.string().default(""),
  channelId: z.string().default(""),
  emoji: z.string().default("💬"),
});

export const RoleHubConfigSchema = z.object({
  groups: z.array(RoleHubGroupSchema).default([]),
  channelOptIns: z.array(ChannelOptInItemSchema).default([]),
  showLiveMemberCount: z.boolean().default(true),
  showAvatarPreviews: z.boolean().default(true),
  snoozeEnabled: z.boolean().default(true),
});

// ============================================================================
// 2. SERVER GUIDE, RULES, TOUR, WELCOME UPGRADES & RESOURCE HUB
// ============================================================================
export const GuideTopicSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1).max(64),
  title: z.string().min(1).max(100),
  category: z.string().default("General"),
  emoji: z.string().default("📖"),
  pages: z.array(z.string()).min(1).default(["Welcome to our server guide!"]),
  keywords: z.array(z.string()).default([]),
  quickActionType: z.enum(["none", "rolehub", "ticket", "portal", "channel"]).default("none"),
  quickActionTarget: z.string().default(""),
});

export const VisualRuleCardSchema = z.object({
  id: z.string().min(1),
  number: z.number().int().min(1).default(1),
  emoji: z.string().default("🌿"),
  title: z.string().min(1).max(80),
  shortSummary: z.string().max(160).default(""),
  detailText: z.string().max(600).default(""),
  doExample: z.string().max(160).default(""),
  dontExample: z.string().max(160).default(""),
});

export const ResourceLinkSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(64),
  url: z.string().default("https://discord.com"),
  description: z.string().max(120).default(""),
  icon: z.string().default("🔗"),
  color: HexColorSchema.default("#7C83FD"),
  showInFooter: z.boolean().default(true),
});

export const ChannelActionHeaderSchema = z.object({
  id: z.string().min(1),
  channelId: z.string().default(""),
  title: z.string().min(1).max(80),
  description: z.string().max(240).default(""),
  friendlyRuleNote: z.string().max(160).default(""),
  actionType: z.enum(["showcase", "playlist", "recs", "ticket", "guide", "none"]).default("none"),
  buttonLabel: z.string().max(60).default("Mulai"),
  gentleSticky: z.boolean().default(false),
  stickyAfterMessages: z.number().int().min(5).max(100).default(15),
  lastMessageId: z.string().default(""),
});

export const TourInterestPackSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(50),
  emoji: z.string().default("✨"),
  roleIds: z.array(z.string()).default([]),
});

export const ChangelogEntrySchema = z.object({
  id: z.string().min(1),
  date: z.string(),
  title: z.string().min(1).max(100),
  summary: z.string().max(400),
  tag: z.enum(["new", "improved", "event", "info"]).default("new"),
});

export const WelcomeUpgradesSchema = z.object({
  dmWelcomeEnabled: z.boolean().default(false),
  dmWelcomeMessage: z
    .string()
    .default("Halo {display_name}! Selamat datang di **{server_name}** 🎉 Klik tombol di bawah untuk lihat panduan cepat & ambil role favoritmu."),
  greetButtonEnabled: z.boolean().default(true),
  greetButtonLabel: z.string().default("👋 Sapa Member Baru"),
  welcomerRoleId: z.string().default(""),
  welcomerCooldownMinutes: z.number().int().min(1).max(120).default(10),
  antiDoublePingSeconds: z.number().int().min(15).max(300).default(60),
  welcomeBackEnabled: z.boolean().default(true),
  welcomeBackAllowRoleRestore: z.boolean().default(true),
  welcomeBackMessage: z
    .string()
    .default("Selamat datang kembali, {user}! 💛 Profil & kenangan lamamu masih kami simpan."),
  firstChatWelcomeEnabled: z.boolean().default(true),
  firstChatChannelIds: z.array(z.string()).default([]),
  firstChatReaction: z.string().default("👋"),
  firstChatMessage: z
    .string()
    .default("Hai {user}, selamat nimbrung pertama kali di **{server_name}**! 🎉"),
});

export const GuideConfigSchema = z.object({
  topics: z.array(GuideTopicSchema).default([]),
  rules: z.array(VisualRuleCardSchema).default([]),
  resources: z.array(ResourceLinkSchema).default([]),
  channelHeaders: z.array(ChannelActionHeaderSchema).default([]),
  tourInterests: z.array(TourInterestPackSchema).default([]),
  changelog: z.array(ChangelogEntrySchema).default([]),
  smartNudgeEnabled: z.boolean().default(false),
  smartNudgeChannelIds: z.array(z.string()).default([]),
  smartNudgeCooldownSeconds: z.number().int().min(15).max(600).default(90),
  welcomeUpgrades: WelcomeUpgradesSchema.default({}),
});

// ============================================================================
// 3. TICKETS & MEMBER HELPDESK (FRICTIONLESS — NO PRE-TICKET SUBJECT MODAL)
// ============================================================================
export const TicketCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  emoji: z.string().default("🎫"),
  description: z.string().max(100).default(""),
  categoryChannelId: z.string().default(""),
  staffRoleIds: z.array(z.string()).default([]),
  friendlyTip: z.string().max(200).default(""),
});

export const TicketQuickReplySchema = z.object({
  id: z.string().min(1),
  key: z.string().min(1).max(40),
  title: z.string().min(1).max(80),
  content: z.string().min(1).max(1500),
});

export const TicketsConfigSchema = z.object({
  categories: z.array(TicketCategorySchema).default([]),
  quickReplies: z.array(TicketQuickReplySchema).default([]),
  availableLabels: z.array(z.string()).default(["Pertanyaan", "Bug", "Booster", "Selesai Cepat"]),
  statusPrefixes: z
    .object({
      open: z.string().default("🟢"),
      claimed: z.string().default("🟡"),
      waiting: z.string().default("⏳"),
    })
    .default({}),
  operatingHours: z
    .object({
      enabled: z.boolean().default(false),
      timezone: z.string().default("Asia/Jakarta"),
      startHour: z.number().int().min(0).max(23).default(9),
      endHour: z.number().int().min(0).max(23).default(22),
      offHoursNotice: z
        .string()
        .default(
          "Saat ini di luar jam aktif staff ({start}:00–{end}:00 WIB). Silakan tulis kendalamu, staff akan membalas secepatnya!"
        ),
    })
    .default({}),
  autoCloseHours: z.number().int().min(0).max(720).default(48),
  autoCloseWarningHours: z.number().int().min(1).max(48).default(6),
  nudgeStaffCooldownMinutes: z.number().int().min(5).max(180).default(30),
  reopenGraceHours: z.number().int().min(0).max(168).default(24),
  transcriptRetentionDays: z.number().int().min(0).max(3650).default(0), // 0 = forever
  showPublicRatingBadge: z.boolean().default(true),
  transcriptLogChannelId: z.string().default(""),
});

// ============================================================================
// 4. MEMBER COMFORT UTILITIES
// ============================================================================
export const UtilitiesConfigSchema = z.object({
  afkEnabled: z.boolean().default(true),
  hiatusEnabled: z.boolean().default(true),
  remindersEnabled: z.boolean().default(true),
  bookmarksEnabled: z.boolean().default(true),
  socialEmbedFixEnabled: z.boolean().default(true),
  socialEmbedChannelIds: z.array(z.string()).default([]), // empty = all channels
  socialEmbedMode: z.enum(["auto", "button"]).default("auto"),
});

// ============================================================================
// 5. BOOSTER & CUSTOM ROLE STUDIO
// ============================================================================
export const BoosterConfigSchema = z.object({
  notifyChannelId: z.string().default(""),
  anchorRoleId: z.string().default(""), // position custom roles below this role
  maxSharedFriends: z.number().int().min(0).max(10).default(3),
  gracePeriodDays: z.number().int().min(0).max(30).default(3),
  allowGradient: z.boolean().default(true),
  allowRoleIcon: z.boolean().default(true),
  allowCustomSignature: z.boolean().default(true),
  allowPersonalAutoReact: z.boolean().default(true),
  autoReactCooldownSeconds: z.number().int().min(10).max(300).default(30),
  extraSignatureRoleIds: z.array(z.string()).default([]),
  perksList: z
    .array(z.string())
    .default([
      "Custom Role 2-Warna Gradient & Upload Icon",
      "Friend Sharing hingga 3 teman",
      "Custom Signature di Profile, ID & Quote Card",
      "Personal Auto-React Emoji saat di-mention",
      "Bonus Entry di semua Giveaway Server",
      "Bingkai Twibbon Eksklusif Booster",
    ]),
});

// ============================================================================
// 6. PROFILES, INTRO, BADGES, BIRTHDAYS & CREATIVE STUDIOS
// ============================================================================
export const CustomIntroFieldSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(45),
  placeholder: z.string().max(80).default(""),
  maxLength: z.number().int().min(10).max(200).default(60),
  required: z.boolean().default(false),
});

export const CardThemePresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  background: z.string().default("#11131A"),
  accent: HexColorSchema.default("#7C83FD"),
  secondary: HexColorSchema.default("#34D399"),
  textColor: HexColorSchema.default("#F8FAFC"),
  boosterOnly: z.boolean().default(false),
});

export const CustomBadgeDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  description: z.string().max(120).default(""),
  howToGet: z.string().max(120).default(""),
  emoji: z.string().default("🏅"),
  assetId: z.string().nullable().default(null),
  autoUnlockRule: z.enum(["manual", "booster", "anniversary_1m", "anniversary_6m", "anniversary_1y", "passport_3"]).default("manual"),
});

export const TwibbonFrameDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(50),
  description: z.string().max(120).default(""),
  assetId: z.string().nullable().default(null),
  borderColor: HexColorSchema.default("#7C83FD"),
  accentColor: HexColorSchema.default("#34D399"),
  boosterOnly: z.boolean().default(false),
});

export const NickStylePresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  prefix: z.string().max(12).default("✦ "),
  suffix: z.string().max(12).default(" ✦"),
  fontStyle: z.enum(["normal", "smallcaps", "serif_bold", "script"]).default("normal"),
});

export const GreetingTemplateDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(50),
  emoji: z.string().default("🎉"),
  headline: z.string().max(60).default("Selamat!"),
  accentColor: HexColorSchema.default("#7C83FD"),
  secondaryColor: HexColorSchema.default("#34D399"),
  stickerAssetIds: z.array(z.string()).default([]),
});

export const ProfilesConfigSchema = z.object({
  introChannelId: z.string().default(""),
  birthdayChannelId: z.string().default(""),
  birthdayRoleId: z.string().default(""),
  anniversaryChannelId: z.string().default(""),
  introFields: z.array(CustomIntroFieldSchema).default([]),
  socialPlatforms: z
    .array(z.string())
    .default(["Instagram", "TikTok", "X / Twitter", "Spotify", "Steam", "Valorant", "MLBB", "Roblox"]),
  cardThemes: z.array(CardThemePresetSchema).default([]),
  badges: z.array(CustomBadgeDefSchema).default([]),
  twibbons: z.array(TwibbonFrameDefSchema).default([]),
  nickPresets: z.array(NickStylePresetSchema).default([]),
  greetingTemplates: z.array(GreetingTemplateDefSchema).default([]),
  allowMemberHeaderAccent: z.boolean().default(true),
  guestbookEnabled: z.boolean().default(true),
  duoCardEnabled: z.boolean().default(true),
});

// ============================================================================
// 7. COMMUNITY WALLS, SHOWCASE, PLAYLIST, RECS, PASSPORT, GIVEAWAYS
// ============================================================================
export const PassportStampDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(50),
  description: z.string().max(120).default(""),
  emoji: z.string().default("🎟️"),
  assetId: z.string().nullable().default(null),
  requiredRoleId: z.string().default(""),
  claimable: z.boolean().default(true),
  expiresAt: z.string().nullable().default(null),
});

export const PassportMilestoneDefSchema = z.object({
  id: z.string().min(1),
  requiredStamps: z.number().int().min(1).max(50).default(3),
  rewardLabel: z.string().min(1).max(80),
  rewardBadgeId: z.string().default(""),
  rewardRoleId: z.string().default(""),
});

export const CommunityConfigSchema = z.object({
  showcaseChannelId: z.string().default(""),
  showcaseCategories: z.array(z.string()).default(["Ilustrasi", "Fotografi", "Setup", "Coding", "Musik"]),
  showcaseMilestoneThresholds: z.array(z.number().int().min(1)).default([5, 10, 25]),
  showcaseCooldownMinutes: z.number().int().min(0).max(1440).default(10),
  playlistChannelId: z.string().default(""),
  playlistRenderMode: z.enum(["canvas", "embed"]).default("canvas"),
  playlistDailyLimit: z.number().int().min(0).max(50).default(3),
  recsChannelId: z.string().default(""),
  recsCategories: z.array(z.string()).default(["Film & Anime", "Game", "Buku", "Tempat Nongkrong"]),
  memoriesWeeklyLimit: z.number().int().min(0).max(50).default(5),
  memoriesEventTags: z.array(z.string()).default(["Mabar", "Nobar", "Voice", "Anniversary", "Random"]),
  shoutoutChannelId: z.string().default(""),
  shoutoutRequireApproval: z.boolean().default(false),
  skillTags: z.array(z.string()).default(["Desain", "Coding", "Edit Video", "Bahasa Inggris", "Tips Game", "Rakit PC"]),
  passportStamps: z.array(PassportStampDefSchema).default([]),
  passportMilestones: z.array(PassportMilestoneDefSchema).default([]),
  giveawayDefaultBonusBooster: z.number().int().min(1).max(10).default(2),
});

// ============================================================================
// 8. ANNOUNCEMENTS, ADMIN INBOX, SEASONAL SKIN, PUBLIC SITE & PORTAL
// ============================================================================
export const CommunityCountdownSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(80),
  description: z.string().max(160).default(""),
  targetAt: z.string(),
  channelId: z.string().default(""),
  enabled: z.boolean().default(true),
});

export const CommunityGoalSchema = z.object({
  enabled: z.boolean().default(false),
  label: z.string().max(80).default("Menuju 500 Member!"),
  metric: z.enum(["members", "boosts", "custom"]).default("members"),
  currentValue: z.number().int().min(0).default(0),
  targetValue: z.number().int().min(1).default(500),
});

export const SeasonalSkinPresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(50),
  startDate: z.string().default(""), // MM-DD
  primaryColor: HexColorSchema.default("#7C83FD"),
  secondaryColor: HexColorSchema.default("#34D399"),
  bannerAssetId: z.string().nullable().default(null),
  twibbonId: z.string().default(""),
  active: z.boolean().default(false),
});

export const PulseCheckConfigSchema = z.object({
  enabled: z.boolean().default(true),
  id: z.string().default("pulse-1"),
  question: z.string().max(120).default("Gimana suasana server minggu ini?"),
  options: z
    .array(z.object({ key: z.string(), emoji: z.string(), label: z.string() }))
    .default([
      { key: "great", emoji: "🤩", label: "Seru banget!" },
      { key: "cozy", emoji: "☕", label: "Nyaman & santai" },
      { key: "quiet", emoji: "🌙", label: "Agak sepi" },
      { key: "ideas", emoji: "💡", label: "Ada ide baru" },
    ]),
});

export const PublicSectionToggleSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  enabled: z.boolean().default(true),
});

export const TeamShowcaseMemberSchema = z.object({
  userId: z.string().default(""),
  name: z.string().min(1).max(50),
  roleTitle: z.string().min(1).max(50),
  bio: z.string().max(160).default(""),
  avatarUrl: z.string().default(""),
});

export const ChannelPreviewCardSchema = z.object({
  channelId: z.string().default(""),
  name: z.string().min(1).max(50),
  emoji: z.string().default("#️⃣"),
  description: z.string().max(140).default(""),
  highlightSnippet: z.string().max(160).default(""),
});

export const PublicSiteConfigSchema = z.object({
  enabled: z.boolean().default(true),
  slug: z.string().max(48).default(""),
  inviteUrl: z.string().default(""),
  heroBannerAssetId: z.string().nullable().default(null),
  heroDescription: z
    .string()
    .max(300)
    .default("Komunitas ramah, tempat nongkrong, berbagi karya, musik, dan kenangan bareng."),
  footerText: z.string().max(160).default("Dibangun dengan penuh kehangatan · Powered by Project Merra"),
  liveTickerEnabled: z.boolean().default(true),
  brandCornerEnabled: z.boolean().default(true),
  brandFanartNote: z
    .string()
    .max(240)
    .default("Bebas berkarya pakai warna & maskot server — jangan lupa share di #showcase!"),
  maintenanceBanner: z
    .object({
      enabled: z.boolean().default(false),
      text: z.string().max(180).default(""),
      tone: z.enum(["info", "warning", "event"]).default("info"),
      expiresAt: z.string().nullable().default(null),
    })
    .default({}),
  teamShowcase: z.array(TeamShowcaseMemberSchema).default([]),
  channelPreviews: z.array(ChannelPreviewCardSchema).default([]),
  sections: z
    .array(PublicSectionToggleSchema)
    .default([
      { id: "countdown", label: "Countdown & Target Komunitas", enabled: true },
      { id: "channel_previews", label: "Intip Suasana Server", enabled: true },
      { id: "giveaways", label: "Giveaway Aktif", enabled: true },
      { id: "memories", label: "Wall of Memories", enabled: true },
      { id: "showcase", label: "Karya Pilihan Showcase", enabled: true },
      { id: "playlist", label: "Community Playlist & Rak Rekomendasi", enabled: true },
      { id: "shoutouts", label: "Papan Terima Kasih & Kata Member", enabled: true },
      { id: "lore", label: "Kamus & Lore Server", enabled: true },
      { id: "quotes", label: "Galeri Kutipan", enabled: true },
      { id: "timeline", label: "Server Journey Timeline", enabled: true },
      { id: "boosters", label: "Hall of Boosters & VIP Perks", enabled: true },
      { id: "rules_guide", label: "Visual Rules, FAQ & Daftar Command", enabled: true },
      { id: "birthdays_badges", label: "Kalender Ultah & Ensiklopedia Badge", enabled: true },
      { id: "team_brand", label: "Meet the Team, Brand Kit & Status Bot", enabled: true },
    ]),
});

export const AnnouncementsConfigSchema = z.object({
  defaultChannelId: z.string().default(""),
  adminDmRecipientIds: z.array(z.string()).default([]),
  quietHours: z
    .object({
      enabled: z.boolean().default(true),
      startHour: z.number().int().min(0).max(23).default(23),
      endHour: z.number().int().min(0).max(23).default(7),
      timezone: z.string().default("Asia/Jakarta"),
    })
    .default({}),
  spotlightEnabled: z.boolean().default(true),
  weeklyDigestEnabled: z.boolean().default(true),
  milestoneTargets: z.array(z.number().int().min(10)).default([50, 100, 250, 500, 1000]),
  countdowns: z.array(CommunityCountdownSchema).default([]),
  communityGoal: CommunityGoalSchema.default({}),
  seasonalSkins: z.array(SeasonalSkinPresetSchema).default([]),
  pulseCheck: PulseCheckConfigSchema.default({}),
  readOnlyModules: z.record(z.string(), z.string()).default({}), // moduleId -> friendly pause message
});

export const Phase2ConfigSchema = z.object({
  rolehub: RoleHubConfigSchema.default({}),
  guide: GuideConfigSchema.default({}),
  tickets: TicketsConfigSchema.default({}),
  utilities: UtilitiesConfigSchema.default({}),
  booster: BoosterConfigSchema.default({}),
  profiles: ProfilesConfigSchema.default({}),
  community: CommunityConfigSchema.default({}),
  announcements: AnnouncementsConfigSchema.default({}),
  publicSite: PublicSiteConfigSchema.default({}),
});

export type RoleHubItem = z.infer<typeof RoleHubItemSchema>;
export type RoleHubGroup = z.infer<typeof RoleHubGroupSchema>;
export type GuideTopic = z.infer<typeof GuideTopicSchema>;
export type VisualRuleCard = z.infer<typeof VisualRuleCardSchema>;
export type TicketCategory = z.infer<typeof TicketCategorySchema>;
export type Phase2Config = z.infer<typeof Phase2ConfigSchema>;

// ============================================================================
// STUDIO 1-CLICK STARTER BLUEPRINT PRESETS (ZERO-HARDCODE, 100% EDITABLE)
// ============================================================================
export interface StudioBlueprintPreset {
  id: string;
  name: string;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  dangerColor: string;
  surfaceColor: string;
}

export const STUDIO_BLUEPRINT_PRESETS: ReadonlyArray<StudioBlueprintPreset> = [
  {
    id: "clean_minimal",
    name: "Clean Minimal",
    description: "Modern, tajam, aksen indigo-emerald bersih.",
    primaryColor: "#7C83FD",
    secondaryColor: "#34D399",
    dangerColor: "#F43F5E",
    surfaceColor: "#11131A",
  },
  {
    id: "soft_pastel",
    name: "Soft Pastel",
    description: "Lembut, estetik lavender & peach untuk komunitas santai.",
    primaryColor: "#C084FC",
    secondaryColor: "#F9A8D4",
    dangerColor: "#FB7185",
    surfaceColor: "#171422",
  },
  {
    id: "warm_cozy",
    name: "Warm Cozy",
    description: "Hangat seperti kafe sore dengan sentuhan amber & sage.",
    primaryColor: "#F59E0B",
    secondaryColor: "#10B981",
    dangerColor: "#EF4444",
    surfaceColor: "#191512",
  },
  {
    id: "neon_night",
    name: "Neon Night",
    description: "Kontras tinggi cyan & magenta untuk komunitas gaming/kreatif.",
    primaryColor: "#38BDF8",
    secondaryColor: "#E879F9",
    dangerColor: "#F43F5E",
    surfaceColor: "#0B1020",
  },
];

export function createDefaultPhase2Config(): Phase2Config {
  return Phase2ConfigSchema.parse({
    rolehub: {
      groups: [
        {
          id: "grp-notif",
          title: "Notifikasi & Ping",
          description: "Pilih info apa saja yang ingin kamu ikuti (bisa di-snooze kapan saja).",
          mode: "multi_select",
          category: "Notifikasi",
          items: [
            {
              id: "item-ev",
              roleId: "",
              label: "Ping Event & Nobar",
              description: "Kabar nobar, mabar, dan acara komunitas",
              rawEmoji: "🎉",
              isPingRole: true,
            },
            {
              id: "item-gw",
              roleId: "",
              label: "Ping Giveaway",
              description: "Notifikasi setiap ada drop & giveaway baru",
              rawEmoji: "🎁",
              isPingRole: true,
            },
          ],
        },
      ],
      channelOptIns: [
        {
          id: "opt-showcase",
          label: "Ruang Showcase & Karya",
          description: "Tampilkan channel pamer ilustrasi, foto, setup, & coding",
          emoji: "🎨",
        },
      ],
    },
    guide: {
      topics: [
        {
          id: "top-start",
          slug: "mulai-disini",
          title: "Baru di Server? Mulai di Sini!",
          category: "Panduan Awal",
          emoji: "🧭",
          pages: [
            "Selamat datang! Kamu bisa langsung ngobrol santai, ambil role di **Role Hub**, atau ketik `/menu` kapan saja untuk akses semua fitur self-service.",
            "Jangan lupa kenalan lewat `/intro` supaya teman-teman makin cepat akrab, dan cek `/kabar` untuk melihat info terbaru server!",
          ],
          keywords: ["baru", "mulai", "cara", "start", "guide"],
          quickActionType: "rolehub",
          quickActionTarget: "",
        },
        {
          id: "top-boost",
          slug: "keuntungan-booster",
          title: "Keuntungan Server Booster",
          category: "Perks",
          emoji: "💎",
          pages: [
            "Server Booster mendapatkan **Custom Role 2-Warna Gradient**, upload icon role, **Friend Sharing** hingga 3 teman, Custom Signature di Kartu Profil, dan Personal Auto-React Emoji!",
          ],
          keywords: ["boost", "booster", "custom role", "gradient", "vip"],
          quickActionType: "portal",
          quickActionTarget: "/portal/booster",
        },
      ],
      rules: [
        {
          id: "rule-1",
          number: 1,
          emoji: "🤝",
          title: "Saling Menghargai & Ramah",
          shortSummary: "Jaga suasana hangat, hindari toxic, SARA, dan drama pribadi di chat publik.",
          detailText:
            "Semua member berhak merasa nyaman di sini. Bercanda boleh, tapi tetap perhatikan batas kenyamanan teman lain.",
          doExample: "Menyapa member baru & berdiskusi dengan santun.",
          dontExample: "Menyerang personal, mengejek, atau memancing keributan.",
        },
        {
          id: "rule-2",
          number: 2,
          emoji: "📌",
          title: "Gunakan Channel Sesuai Topiknya",
          shortSummary: "Kirim karya di #showcase, lagu di #playlist, dan gunakan #helpdesk kalau butuh bantuan.",
          detailText:
            "Setiap channel punya kartu panduan singkat di atasnya agar obrolan tetap rapi dan enak dibaca.",
          doExample: "Kirim link Spotify favorit di #playlist.",
          dontExample: "Spam link promosi di channel obrolan umum.",
        },
      ],
      resources: [
        {
          id: "res-portal",
          label: "Member Portal & Etalase",
          url: "/",
          description: "Akses Wall of Memories, Playlist, Profil, & Self-Service",
          icon: "🌐",
          color: "#7C83FD",
          showInFooter: true,
        },
      ],
      tourInterests: [
        { id: "int-chat", label: "Ngobrol Santai", emoji: "☕", roleIds: [] },
        { id: "int-game", label: "Gaming & Mabar", emoji: "🎮", roleIds: [] },
        { id: "int-art", label: "Karya & Kreatif", emoji: "🎨", roleIds: [] },
      ],
      changelog: [
        {
          id: "chg-init",
          date: new Date().toISOString().slice(0, 10),
          title: "Fase 2 — Member-Centered & Self-Service Suite Aktif!",
          summary:
            "Kini tersedia /menu, Role Hub, Server Guide, Tickets, Booster Studio, Member Portal, Wall of Memories, & Channel Playlist.",
          tag: "new",
        },
      ],
    },
    tickets: {
      categories: [
        {
          id: "cat-general",
          name: "Bantuan Umum",
          emoji: "💬",
          description: "Pertanyaan seputar server, fitur, atau kendala ringan",
          friendlyTip: "Tips: kamu boleh langsung jelaskan kendalamu atau kirim screenshot biar staff makin cepat bantu!",
        },
        {
          id: "cat-booster",
          name: "Bantuan Booster & Perks",
          emoji: "💎",
          description: "Kendala custom role, hadiah giveaway, atau badge",
          friendlyTip: "Tips: sebutkan nama role atau hadiah giveaway yang ingin ditanyakan.",
        },
      ],
      quickReplies: [
        {
          id: "qr-greet",
          key: "sapa",
          title: "Sapaan Awal Staff",
          content: "Halo! Terima kasih sudah menghubungi tim kami. Ada yang bisa kami bantu hari ini? 😊",
        },
        {
          id: "qr-done",
          key: "selesai",
          title: "Konfirmasi Selesai",
          content: "Kalau sudah beres semua, kamu bisa klik tombol **Tutup Tiket** ya. Terima kasih! ✨",
        },
      ],
    },
    profiles: {
      introFields: [
        { id: "nickname", label: "Nama Panggilan", placeholder: "Boleh dipanggil apa?", maxLength: 32, required: true },
        { id: "domicile", label: "Domisili / Zona", placeholder: "Jakarta / Bandung / WIB", maxLength: 40, required: false },
        { id: "hobbies", label: "Hobi & Game Favorit", placeholder: "Gambar, Valorant, Nonton Anime...", maxLength: 80, required: false },
        { id: "funfact", label: "Fun Fact Singkat", placeholder: "1 hal seru tentang kamu!", maxLength: 100, required: false },
      ],
      cardThemes: [
        { id: "theme-indigo", name: "Merra Indigo", background: "#11131A", accent: "#7C83FD", secondary: "#34D399", textColor: "#F8FAFC", boosterOnly: false },
        { id: "theme-pastel", name: "Lavender Dream", background: "#1A1424", accent: "#C084FC", secondary: "#F9A8D4", textColor: "#FDF4FF", boosterOnly: false },
        { id: "theme-amber", name: "Cozy Sunset", background: "#1B1510", accent: "#F59E0B", secondary: "#34D399", textColor: "#FFFBEB", boosterOnly: false },
        { id: "theme-booster", name: "Booster Prism", background: "#0F172A", accent: "#38BDF8", secondary: "#E879F9", textColor: "#F8FAFC", boosterOnly: true },
      ],
      badges: [
        { id: "badge-og", name: "Member Awal", description: "Bergabung sejak masa awal server.", howToGet: "Diberikan kepada anggota awal komunitas.", emoji: "🌟", assetId: null, autoUnlockRule: "manual" },
        { id: "badge-booster", name: "Server Booster", description: "Mendukung server dengan Nitro Boost.", howToGet: "Otomatis terbuka saat sedang boost server.", emoji: "💎", assetId: null, autoUnlockRule: "booster" },
        { id: "badge-1y", name: "1 Tahun Bersama", description: "Merayakan 1 tahun bergabung di server.", howToGet: "Otomatis terbuka saat Server Anniversary ke-1.", emoji: "🎂", assetId: null, autoUnlockRule: "anniversary_1y" },
        { id: "badge-explorer", name: "Penjelajah Event", description: "Mengumpulkan 3 stempel di Buku Paspor.", howToGet: "Klaim minimal 3 stempel event.", emoji: "🧭", assetId: null, autoUnlockRule: "passport_3" },
      ],
      twibbons: [
        { id: "twb-server", name: "Frame Resmi Komunitas", description: "Bingkai klasik dengan warna brand server.", assetId: null, borderColor: "#7C83FD", accentColor: "#34D399", boosterOnly: false },
        { id: "twb-booster", name: "Frame Eksklusif Booster", description: "Bingkai spesial berkilau khusus Server Booster.", assetId: null, borderColor: "#E879F9", accentColor: "#38BDF8", boosterOnly: true },
      ],
      nickPresets: [
        { id: "nick-star", name: "Bintang Minimal", prefix: "✦ ", suffix: " ✦", fontStyle: "normal" },
        { id: "nick-bracket", name: "Aesthetic Bracket", prefix: "『 ", suffix: " 』", fontStyle: "smallcaps" },
        { id: "nick-soft", name: "Soft Sparkle", prefix: "⋆｡°✩ ", suffix: " ✩°｡⋆", fontStyle: "normal" },
      ],
      greetingTemplates: [
        { id: "grt-bday", name: "Selamat Ulang Tahun", emoji: "🎂", headline: "Happy Birthday!", accentColor: "#F472B6", secondaryColor: "#FBBF24", stickerAssetIds: [] },
        { id: "grt-cheer", name: "Semangat Ujian / Kerja", emoji: "🔥", headline: "Kamu Pasti Bisa!", accentColor: "#38BDF8", secondaryColor: "#34D399", stickerAssetIds: [] },
        { id: "grt-thanks", name: "Makasih Banyak", emoji: "💌", headline: "Terima Kasih!", accentColor: "#A78BFA", secondaryColor: "#34D399", stickerAssetIds: [] },
        { id: "grt-congrats", name: "Congrats!", emoji: "🎉", headline: "Selamat Ya!", accentColor: "#F59E0B", secondaryColor: "#7C83FD", stickerAssetIds: [] },
      ],
    },
    community: {
      passportStamps: [
        { id: "stmp-welcome", name: "Stempel Penyambutan", description: "Stempel pertama untuk setiap anggota komunitas.", emoji: "🌸", assetId: null, requiredRoleId: "", claimable: true, expiresAt: null },
        { id: "stmp-nobar", name: "Malam Nobar", description: "Ikut meramaikan sesi nonton bareng komunitas.", emoji: "🎬", assetId: null, requiredRoleId: "", claimable: true, expiresAt: null },
      ],
      passportMilestones: [
        { id: "ms-3", requiredStamps: 3, rewardLabel: "Buka Badge 'Penjelajah Event'", rewardBadgeId: "badge-explorer", rewardRoleId: "" },
      ],
    },
  });
}
