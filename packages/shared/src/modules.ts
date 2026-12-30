export type ModuleSuite =
  | "panels"
  | "community"
  | "voice_music"
  | "staff_mod"
  | "humas_crm"
  | "booster_economy";

export interface EmojiSlotDefinition {
  key: string;
  label: string;
  description: string;
  fallback: string;
}

export interface ModuleCatalogItem {
  id: string;
  name: string;
  description: string;
  suite: ModuleSuite;
  phase: 1 | 2 | 3 | 4 | 5;
  defaultEnabled: boolean;
  hasCardComposer: boolean;
  hasMessageTemplate: boolean;
  emojiSlots: EmojiSlotDefinition[];
}

export const MODULE_CATALOG: ReadonlyArray<ModuleCatalogItem> = [
  {
    id: "welcome",
    name: "Welcome & Goodbye",
    description: "Custom PNG/GIF cards & Components V2 greetings when members join or leave.",
    suite: "panels",
    phase: 1,
    defaultEnabled: true,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "welcome.status", label: "Status Icon", description: "Online/join indicator", fallback: "🟢" },
      { key: "welcome.user", label: "Member Icon", description: "Username line icon", fallback: "👤" },
      { key: "welcome.count", label: "Member Count Icon", description: "Member number icon", fallback: "👥" },
      { key: "welcome.date", label: "Date Icon", description: "Join date icon", fallback: "📅" },
      { key: "welcome.rules", label: "Rules Button Icon", description: "Rules link button", fallback: "📜" },
    ],
  },
  {
    id: "rolehub",
    name: "Role Hub",
    description: "Multi-dropdown self-role panel with in-place Components V2 live sync.",
    suite: "panels",
    phase: 2,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "rolehub.header", label: "Header Icon", description: "Panel title icon", fallback: "🎭" },
      { key: "rolehub.category", label: "Category Icon", description: "Default role category icon", fallback: "✦" },
    ],
  },
  {
    id: "guide",
    name: "Server Guide",
    description: "Interactive information hub with dropdown topics & ephemeral responses.",
    suite: "panels",
    phase: 2,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "guide.header", label: "Guide Icon", description: "Guide panel icon", fallback: "🧭" },
    ],
  },
  {
    id: "tickets",
    name: "Tickets & Transcripts",
    description: "Categorized support tickets with web transcript viewer.",
    suite: "humas_crm",
    phase: 2,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "tickets.open", label: "Open Ticket Icon", description: "Create ticket button", fallback: "🎫" },
      { key: "tickets.close", label: "Close Ticket Icon", description: "Close ticket button", fallback: "🔒" },
    ],
  },
  {
    id: "moderation",
    name: "Moderation & Cases",
    description: "Kick, ban, timeout, warn with custom Canvas case banners & logs.",
    suite: "staff_mod",
    phase: 2,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "mod.kick", label: "Kick Icon", description: "Kick notice icon", fallback: "🚪" },
      { key: "mod.ban", label: "Ban Icon", description: "Ban notice icon", fallback: "🔨" },
      { key: "mod.moderator", label: "Moderator Icon", description: "Moderator line icon", fallback: "🛡️" },
    ],
  },
  {
    id: "booster",
    name: "Booster & Custom Roles",
    description: "Boost notifications + 2-color gradient custom role studio & friend sharing.",
    suite: "booster_economy",
    phase: 2,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "booster.gem", label: "Boost Gem Icon", description: "Boost notification & button icon", fallback: "💎" },
    ],
  },
  {
    id: "leveling",
    name: "3-Track Leveling & Streaks",
    description: "Separate Chat, Voice, and Overall levels + GIF level-up & Voice Pair Streaks.",
    suite: "community",
    phase: 3,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "level.up", label: "Level Up Icon", description: "Level up notice icon", fallback: "✨" },
      { key: "level.streak", label: "Streak Icon", description: "Voice pair streak icon", fallback: "🔥" },
    ],
  },
  {
    id: "tempvoice",
    name: "TempVoice 15-Button",
    description: "Dynamic temporary voice rooms with 15 controls & AFK/Music bot keep-alive.",
    suite: "voice_music",
    phase: 3,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "tv.name", label: "Rename Room", description: "TempVoice button", fallback: "✏️" },
      { key: "tv.limit", label: "User Limit", description: "TempVoice button", fallback: "👥" },
      { key: "tv.privacy", label: "Privacy", description: "TempVoice button", fallback: "🔒" },
      { key: "tv.trust", label: "Trust User", description: "TempVoice button", fallback: "✅" },
      { key: "tv.kick", label: "Kick User", description: "TempVoice button", fallback: "👢" },
      { key: "tv.claim", label: "Claim Room", description: "TempVoice button", fallback: "👑" },
      { key: "tv.delete", label: "Delete Room", description: "TempVoice button", fallback: "🗑️" },
    ],
  },
  {
    id: "music",
    name: "Music & 24/7 Radio",
    description: "DisTube v5 music & radio engine with Components V2 player & Web Queue.",
    suite: "voice_music",
    phase: 3,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "music.play", label: "Play / Pause", description: "Player control", fallback: "⏯️" },
      { key: "music.skip", label: "Skip", description: "Player control", fallback: "⏭️" },
      { key: "music.stop", label: "Stop", description: "Player control", fallback: "⏹️" },
      { key: "music.loop", label: "Loop", description: "Player control", fallback: "🔁" },
      { key: "music.queue", label: "Queue", description: "Player control", fallback: "📜" },
    ],
  },
  {
    id: "humas",
    name: "Humas Desk & Anon Chat",
    description: "Real-time multi-admin web roomchat, 2-way Anon Chat, Aspirasi & Surveys.",
    suite: "humas_crm",
    phase: 4,
    defaultEnabled: false,
    hasCardComposer: false,
    hasMessageTemplate: true,
    emojiSlots: [],
  },
  {
    id: "partnership",
    name: "Partnership CRM",
    description: "Partner database, PIC tracking, invite validation, RSVP & segmented broadcast.",
    suite: "humas_crm",
    phase: 4,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [],
  },
  {
    id: "stafftrack",
    name: "Staff Activity Tracker",
    description: "General chat KPI tracker (anti-spam 4-word filter, daily targets, cross-server log).",
    suite: "staff_mod",
    phase: 4,
    defaultEnabled: false,
    hasCardComposer: false,
    hasMessageTemplate: true,
    emojiSlots: [],
  },
  {
    id: "recruitment",
    name: "Open Recruitment",
    description: "Dynamic divisions, Discord & Web application forms, live status & review panel.",
    suite: "staff_mod",
    phase: 4,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [
      { key: "recruit.open", label: "Open Status", description: "Open division badge", fallback: "🟢" },
      { key: "recruit.closed", label: "Closed Status", description: "Closed division badge", fallback: "🔴" },
    ],
  },
  {
    id: "economy",
    name: "Economy & Mini-Games",
    description: "Currency, jobs, shop, coinflip, slots, crash, minesweeper & blackjack.",
    suite: "booster_economy",
    phase: 5,
    defaultEnabled: false,
    hasCardComposer: false,
    hasMessageTemplate: true,
    emojiSlots: [],
  },
  {
    id: "menfess",
    name: "Menfess & Suggestions",
    description: "Anonymous menfess & community suggestion box with voting.",
    suite: "community",
    phase: 5,
    defaultEnabled: false,
    hasCardComposer: false,
    hasMessageTemplate: true,
    emojiSlots: [],
  },
  {
    id: "donations",
    name: "Donations & Supporter Wall",
    description: "Supporter logs, custom perks & public hall of fame.",
    suite: "booster_economy",
    phase: 5,
    defaultEnabled: false,
    hasCardComposer: true,
    hasMessageTemplate: true,
    emojiSlots: [],
  },
];

export const ALL_EMOJI_SLOTS: ReadonlyArray<EmojiSlotDefinition> = MODULE_CATALOG.flatMap(
  (m) => m.emojiSlots
);
