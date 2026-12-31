import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export const PHASE2_MIGRATION_SQL = `
  CREATE TABLE IF NOT EXISTS member_prefs (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    dm_reminder INTEGER NOT NULL DEFAULT 1,
    dm_bookmark INTEGER NOT NULL DEFAULT 1,
    dm_transcript INTEGER NOT NULL DEFAULT 1,
    dm_capsule INTEGER NOT NULL DEFAULT 1,
    dm_birthday INTEGER NOT NULL DEFAULT 1,
    dm_giveaway INTEGER NOT NULL DEFAULT 1,
    birthday_privacy TEXT NOT NULL DEFAULT 'public',
    locale TEXT NOT NULL DEFAULT 'id',
    theme_mode TEXT NOT NULL DEFAULT 'auto',
    pinned_menus_json TEXT NOT NULL DEFAULT '[]',
    fallback_inbox_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS role_snoozes (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role_ids_json TEXT NOT NULL,
    expires_at TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS guide_analytics (
    guild_id TEXT NOT NULL,
    topic_id TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    helpful_yes INTEGER NOT NULL DEFAULT 0,
    helpful_no INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, topic_id)
  );

  CREATE TABLE IF NOT EXISTS tickets (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    ticket_number INTEGER NOT NULL,
    category_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    claimed_by_id TEXT,
    claimed_by_name TEXT,
    status TEXT NOT NULL DEFAULT 'open',
    labels_json TEXT NOT NULL DEFAULT '[]',
    rating INTEGER,
    rating_comment TEXT,
    last_activity_at TEXT NOT NULL,
    warned_inactivity_at TEXT,
    created_at TEXT NOT NULL,
    closed_at TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_tickets_guild ON tickets (guild_id, status, created_at DESC);

  CREATE TABLE IF NOT EXISTS ticket_messages (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_avatar TEXT,
    is_staff INTEGER NOT NULL DEFAULT 0,
    content TEXT NOT NULL,
    attachments_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_ticket_msgs ON ticket_messages (ticket_id, created_at ASC);

  CREATE TABLE IF NOT EXISTS ticket_share_links (
    token TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL,
    guild_id TEXT NOT NULL,
    created_by TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS member_afk (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'afk',
    reason TEXT NOT NULL DEFAULT 'Sedang AFK',
    expires_at TEXT,
    left_messages_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS member_reminders (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    channel_id TEXT,
    message TEXT NOT NULL,
    remind_at TEXT NOT NULL,
    delivered INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_reminders_due ON member_reminders (delivered, remind_at);

  CREATE TABLE IF NOT EXISTS member_bookmarks (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    content TEXT NOT NULL,
    jump_url TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS member_profiles (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    display_name TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT '',
    member_number INTEGER NOT NULL DEFAULT 1,
    bio TEXT NOT NULL DEFAULT '',
    intro_answers_json TEXT NOT NULL DEFAULT '{}',
    social_links_json TEXT NOT NULL DEFAULT '{}',
    selected_badges_json TEXT NOT NULL DEFAULT '[]',
    unlocked_badges_json TEXT NOT NULL DEFAULT '[]',
    card_theme_id TEXT NOT NULL DEFAULT 'theme-indigo',
    header_accent TEXT NOT NULL DEFAULT '',
    custom_signature TEXT NOT NULL DEFAULT '',
    favorite_song_json TEXT,
    birthday_md TEXT,
    birthday_opt_in INTEGER NOT NULL DEFAULT 1,
    guestbook_enabled INTEGER NOT NULL DEFAULT 1,
    spotlight_opt_in INTEGER NOT NULL DEFAULT 1,
    saved_roles_json TEXT NOT NULL DEFAULT '[]',
    joined_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_profiles_guild ON member_profiles (guild_id, updated_at DESC);

  CREATE TABLE IF NOT EXISTS profile_guestbook (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    target_user_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_avatar TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    liked INTEGER NOT NULL DEFAULT 0,
    owner_reply TEXT,
    kind TEXT NOT NULL DEFAULT 'guestbook',
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_guestbook_target ON profile_guestbook (guild_id, target_user_id, kind, created_at DESC);

  CREATE TABLE IF NOT EXISTS member_duos (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_a TEXT NOT NULL,
    user_b TEXT NOT NULL,
    user_a_name TEXT NOT NULL,
    user_b_name TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT 'Bestie Duo',
    status TEXT NOT NULL DEFAULT 'pending',
    last_milestone TEXT,
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_duos_guild ON member_duos (guild_id, status);

  CREATE TABLE IF NOT EXISTS booster_roles (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    role_id TEXT,
    role_name TEXT NOT NULL DEFAULT 'Custom Booster',
    color_primary TEXT NOT NULL DEFAULT '#7C83FD',
    color_secondary TEXT NOT NULL DEFAULT '#E879F9',
    icon_url TEXT,
    shared_user_ids_json TEXT NOT NULL DEFAULT '[]',
    auto_react_emoji TEXT,
    boost_since TEXT,
    grace_until TEXT,
    archived_json TEXT,
    updated_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS nick_history (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    original_nick TEXT NOT NULL DEFAULT '',
    history_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS time_capsules (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    message TEXT NOT NULL,
    deliver_at TEXT NOT NULL,
    delivered_at TEXT,
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_capsules_due ON time_capsules (delivered_at, deliver_at);

  CREATE TABLE IF NOT EXISTS giveaways (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    host_id TEXT NOT NULL,
    prize TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    winners_count INTEGER NOT NULL DEFAULT 1,
    required_role_id TEXT,
    booster_bonus INTEGER NOT NULL DEFAULT 2,
    ends_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    winner_ids_json TEXT NOT NULL DEFAULT '[]',
    claimed_ids_json TEXT NOT NULL DEFAULT '[]',
    total_entries INTEGER NOT NULL DEFAULT 0,
    bonus_entries INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_giveaways_guild ON giveaways (guild_id, status, ends_at);

  CREATE TABLE IF NOT EXISTS giveaway_entries (
    giveaway_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    weight INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    PRIMARY KEY (giveaway_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS showcase_posts (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT NOT NULL,
    thread_id TEXT,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_avatar TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    category_tag TEXT NOT NULL DEFAULT 'Umum',
    image_url TEXT NOT NULL DEFAULT '',
    likes_json TEXT NOT NULL DEFAULT '[]',
    milestone_notified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_showcase_guild ON showcase_posts (guild_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS passport_claims (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    stamp_id TEXT NOT NULL,
    claimed_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, stamp_id)
  );

  CREATE TABLE IF NOT EXISTS community_memories (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    image_url TEXT NOT NULL,
    file_hash TEXT,
    caption TEXT NOT NULL DEFAULT '',
    event_tag TEXT NOT NULL DEFAULT 'Random',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_memories_guild ON community_memories (guild_id, status, created_at DESC);

  CREATE TABLE IF NOT EXISTS community_quotes (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_avatar TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    quoted_by_id TEXT NOT NULL,
    quoted_by_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_quotes_guild ON community_quotes (guild_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS playlist_tracks (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL DEFAULT '',
    cover_url TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    likes_json TEXT NOT NULL DEFAULT '[]',
    is_featured_week INTEGER NOT NULL DEFAULT 0,
    discord_message_id TEXT,
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_playlist_guild ON playlist_tracks (guild_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS community_recs (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    cover_url TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    likes_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_recs_guild ON community_recs (guild_id, category, created_at DESC);

  CREATE TABLE IF NOT EXISTS server_lore (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    term TEXT NOT NULL,
    definition TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    views INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_lore_guild ON server_lore (guild_id, status, views DESC);

  CREATE TABLE IF NOT EXISTS community_shoutouts (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    from_user_id TEXT NOT NULL,
    from_user_name TEXT NOT NULL,
    to_user_id TEXT NOT NULL,
    to_user_name TEXT NOT NULL,
    message TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#FEF08A',
    status TEXT NOT NULL DEFAULT 'approved',
    is_testimonial INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_shoutouts_guild ON community_shoutouts (guild_id, status, created_at DESC);

  CREATE TABLE IF NOT EXISTS skill_entries (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    avatar_url TEXT NOT NULL DEFAULT '',
    skill_tag TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id, skill_tag)
  );

  CREATE TABLE IF NOT EXISTS asset_wishlist (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'emoji',
    image_url TEXT NOT NULL,
    file_hash TEXT,
    upvotes_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_wishlist_guild ON asset_wishlist (guild_id, status, created_at DESC);

  CREATE TABLE IF NOT EXISTS admin_inbox_drafts (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    payload_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending',
    dm_reminded_at TEXT,
    published_at TEXT,
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_inbox_guild ON admin_inbox_drafts (guild_id, status, created_at DESC);

  CREATE TABLE IF NOT EXISTS timeline_events (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    event_date TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'milestone',
    created_at TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_timeline_guild ON timeline_events (guild_id, event_date DESC);

  CREATE TABLE IF NOT EXISTS countdown_reminders (
    guild_id TEXT NOT NULL,
    countdown_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    reminded INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, countdown_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS pulse_votes (
    guild_id TEXT NOT NULL,
    pulse_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    option_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, pulse_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS public_metrics (
    guild_id TEXT PRIMARY KEY,
    join_clicks INTEGER NOT NULL DEFAULT 0,
    page_views INTEGER NOT NULL DEFAULT 0,
    cards_generated INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );
`;

export interface MemberPrefs {
  guildId: string;
  userId: string;
  dmReminder: boolean;
  dmBookmark: boolean;
  dmTranscript: boolean;
  dmCapsule: boolean;
  dmBirthday: boolean;
  dmGiveaway: boolean;
  birthdayPrivacy: "public" | "dm" | "off";
  locale: "id" | "en";
  themeMode: "auto" | "dark" | "light";
  pinnedMenus: string[];
  fallbackInbox: Array<{ id: string; title: string; content: string; createdAt: string; read?: boolean }>;
  updatedAt: string;
}

export interface TicketRecord {
  id: string;
  guildId: string;
  ticketNumber: number;
  categoryId: string;
  channelId: string;
  ownerId: string;
  ownerName: string;
  claimedById: string | null;
  claimedByName: string | null;
  status: "open" | "claimed" | "waiting" | "closed";
  labels: string[];
  rating: number | null;
  ratingComment: string | null;
  lastActivityAt: string;
  warnedInactivityAt: string | null;
  createdAt: string;
  closedAt: string | null;
  isDemo: boolean;
}

export interface TicketMessageRecord {
  id: string;
  ticketId: string;
  guildId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  isStaff: boolean;
  content: string;
  attachments: string[];
  createdAt: string;
}

export interface MemberAfkRecord {
  guildId: string;
  userId: string;
  mode: "afk" | "hiatus";
  reason: string;
  expiresAt: string | null;
  leftMessages: Array<{ fromId: string; fromName: string; content: string; createdAt: string }>;
  createdAt: string;
}

export class Phase2Store {
  constructor(public readonly db: DatabaseSync) {}

  // ---- Member Preferences & DM Fallback ----
  getMemberPrefs(guildId: string, userId: string): MemberPrefs {
    const row = this.db
      .prepare("SELECT * FROM member_prefs WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    if (!row) {
      return {
        guildId,
        userId,
        dmReminder: true,
        dmBookmark: true,
        dmTranscript: true,
        dmCapsule: true,
        dmBirthday: true,
        dmGiveaway: true,
        birthdayPrivacy: "public",
        locale: "id",
        themeMode: "auto",
        pinnedMenus: ["profiles", "rolehub", "booster", "memories"],
        fallbackInbox: [],
        updatedAt: new Date().toISOString(),
      };
    }
    return {
      guildId: String(row.guild_id),
      userId: String(row.user_id),
      dmReminder: Boolean(row.dm_reminder),
      dmBookmark: Boolean(row.dm_bookmark),
      dmTranscript: Boolean(row.dm_transcript),
      dmCapsule: Boolean(row.dm_capsule),
      dmBirthday: Boolean(row.dm_birthday),
      dmGiveaway: Boolean(row.dm_giveaway),
      birthdayPrivacy: (row.birthday_privacy as MemberPrefs["birthdayPrivacy"]) || "public",
      locale: (row.locale as MemberPrefs["locale"]) || "id",
      themeMode: (row.theme_mode as MemberPrefs["themeMode"]) || "auto",
      pinnedMenus: JSON.parse(String(row.pinned_menus_json || "[]")),
      fallbackInbox: JSON.parse(String(row.fallback_inbox_json || "[]")),
      updatedAt: String(row.updated_at),
    };
  }

  saveMemberPrefs(prefs: MemberPrefs): MemberPrefs {
    const now = new Date().toISOString();
    const updated = { ...prefs, updatedAt: now };
    this.db
      .prepare(
        `INSERT INTO member_prefs (
          guild_id, user_id, dm_reminder, dm_bookmark, dm_transcript, dm_capsule,
          dm_birthday, dm_giveaway, birthday_privacy, locale, theme_mode,
          pinned_menus_json, fallback_inbox_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(guild_id, user_id) DO UPDATE SET
          dm_reminder = excluded.dm_reminder,
          dm_bookmark = excluded.dm_bookmark,
          dm_transcript = excluded.dm_transcript,
          dm_capsule = excluded.dm_capsule,
          dm_birthday = excluded.dm_birthday,
          dm_giveaway = excluded.dm_giveaway,
          birthday_privacy = excluded.birthday_privacy,
          locale = excluded.locale,
          theme_mode = excluded.theme_mode,
          pinned_menus_json = excluded.pinned_menus_json,
          fallback_inbox_json = excluded.fallback_inbox_json,
          updated_at = excluded.updated_at`
      )
      .run(
        updated.guildId,
        updated.userId,
        updated.dmReminder ? 1 : 0,
        updated.dmBookmark ? 1 : 0,
        updated.dmTranscript ? 1 : 0,
        updated.dmCapsule ? 1 : 0,
        updated.dmBirthday ? 1 : 0,
        updated.dmGiveaway ? 1 : 0,
        updated.birthdayPrivacy,
        updated.locale,
        updated.themeMode,
        JSON.stringify(updated.pinnedMenus.slice(0, 4)),
        JSON.stringify(updated.fallbackInbox.slice(-50)),
        now
      );
    return updated;
  }

  pushFallbackMessage(guildId: string, userId: string, title: string, content: string): void {
    const prefs = this.getMemberPrefs(guildId, userId);
    prefs.fallbackInbox.push({
      id: `fb-${crypto.randomUUID().slice(0, 8)}`,
      title,
      content,
      createdAt: new Date().toISOString(),
      read: false,
    });
    this.saveMemberPrefs(prefs);
  }

  markFallbackInboxRead(guildId: string, userId: string): void {
    const prefs = this.getMemberPrefs(guildId, userId);
    prefs.fallbackInbox = prefs.fallbackInbox.map((m) => ({ ...m, read: true }));
    this.saveMemberPrefs(prefs);
  }

  // ---- Role Snoozes ----
  getRoleSnooze(guildId: string, userId: string): { roleIds: string[]; expiresAt: string | null } | null {
    const row = this.db
      .prepare("SELECT * FROM role_snoozes WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      roleIds: JSON.parse(String(row.role_ids_json || "[]")),
      expiresAt: row.expires_at ? String(row.expires_at) : null,
    };
  }

  setRoleSnooze(guildId: string, userId: string, roleIds: string[], expiresAt: string | null): void {
    this.db
      .prepare(
        `INSERT INTO role_snoozes (guild_id, user_id, role_ids_json, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET
           role_ids_json = excluded.role_ids_json,
           expires_at = excluded.expires_at`
      )
      .run(guildId, userId, JSON.stringify(roleIds), expiresAt, new Date().toISOString());
  }

  clearRoleSnooze(guildId: string, userId: string): void {
    this.db.prepare("DELETE FROM role_snoozes WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
  }

  listExpiredSnoozes(nowIso: string): Array<{ guildId: string; userId: string; roleIds: string[] }> {
    const rows = this.db
      .prepare("SELECT * FROM role_snoozes WHERE expires_at IS NOT NULL AND expires_at <= ?")
      .all(nowIso) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      roleIds: JSON.parse(String(r.role_ids_json || "[]")),
    }));
  }

  // ---- Guide Analytics ----
  recordGuideEvent(guildId: string, topicId: string, field: "views" | "helpful_yes" | "helpful_no"): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO guide_analytics (guild_id, topic_id, views, helpful_yes, helpful_no, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, topic_id) DO UPDATE SET
           ${field} = guide_analytics.${field} + 1,
           updated_at = excluded.updated_at`
      )
      .run(
        guildId,
        topicId,
        field === "views" ? 1 : 0,
        field === "helpful_yes" ? 1 : 0,
        field === "helpful_no" ? 1 : 0,
        now
      );
  }

  listGuideAnalytics(guildId: string): Array<{ topicId: string; views: number; helpfulYes: number; helpfulNo: number }> {
    const rows = this.db
      .prepare("SELECT * FROM guide_analytics WHERE guild_id = ? ORDER BY views DESC")
      .all(guildId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      topicId: String(r.topic_id),
      views: Number(r.views),
      helpfulYes: Number(r.helpful_yes),
      helpfulNo: Number(r.helpful_no),
    }));
  }

  // ---- Tickets & Transcripts ----
  private mapTicket(r: Record<string, unknown>): TicketRecord {
    return {
      id: String(r.id),
      guildId: String(r.guild_id),
      ticketNumber: Number(r.ticket_number),
      categoryId: String(r.category_id),
      channelId: String(r.channel_id),
      ownerId: String(r.owner_id),
      ownerName: String(r.owner_name),
      claimedById: r.claimed_by_id ? String(r.claimed_by_id) : null,
      claimedByName: r.claimed_by_name ? String(r.claimed_by_name) : null,
      status: r.status as TicketRecord["status"],
      labels: JSON.parse(String(r.labels_json || "[]")),
      rating: r.rating !== null && r.rating !== undefined ? Number(r.rating) : null,
      ratingComment: r.rating_comment ? String(r.rating_comment) : null,
      lastActivityAt: String(r.last_activity_at),
      warnedInactivityAt: r.warned_inactivity_at ? String(r.warned_inactivity_at) : null,
      createdAt: String(r.created_at),
      closedAt: r.closed_at ? String(r.closed_at) : null,
      isDemo: Boolean(r.is_demo),
    };
  }

  nextTicketNumber(guildId: string): number {
    const row = this.db
      .prepare("SELECT MAX(ticket_number) as m FROM tickets WHERE guild_id = ?")
      .get(guildId) as { m: number | null } | undefined;
    return Number(row?.m ?? 0) + 1;
  }

  createTicket(input: {
    guildId: string;
    categoryId: string;
    channelId: string;
    ownerId: string;
    ownerName: string;
    isDemo?: boolean;
  }): TicketRecord {
    const id = `tkt-${crypto.randomUUID().slice(0, 8)}`;
    const ticketNumber = this.nextTicketNumber(input.guildId);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO tickets (
          id, guild_id, ticket_number, category_id, channel_id, owner_id, owner_name,
          status, labels_json, last_activity_at, created_at, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', '[]', ?, ?, ?)`
      )
      .run(
        id,
        input.guildId,
        ticketNumber,
        input.categoryId,
        input.channelId,
        input.ownerId,
        input.ownerName,
        now,
        now,
        input.isDemo ? 1 : 0
      );
    return this.getTicket(id)!;
  }

  getTicket(ticketId: string): TicketRecord | null {
    const r = this.db.prepare("SELECT * FROM tickets WHERE id = ?").get(ticketId) as
      | Record<string, unknown>
      | undefined;
    return r ? this.mapTicket(r) : null;
  }

  getTicketByChannel(channelId: string): TicketRecord | null {
    const r = this.db.prepare("SELECT * FROM tickets WHERE channel_id = ?").get(channelId) as
      | Record<string, unknown>
      | undefined;
    return r ? this.mapTicket(r) : null;
  }

  listTickets(guildId: string, opts?: { ownerId?: string; status?: string; label?: string; limit?: number }): TicketRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM tickets WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(guildId, opts?.limit ?? 100) as Array<Record<string, unknown>>;
    return rows
      .map((r) => this.mapTicket(r))
      .filter((t) => {
        if (opts?.ownerId && t.ownerId !== opts.ownerId) return false;
        if (opts?.status && t.status !== opts.status) return false;
        if (opts?.label && !t.labels.includes(opts.label)) return false;
        return true;
      });
  }

  updateTicket(
    ticketId: string,
    patch: Partial<
      Pick<
        TicketRecord,
        "status" | "claimedById" | "claimedByName" | "labels" | "rating" | "ratingComment" | "lastActivityAt" | "warnedInactivityAt" | "closedAt"
      >
    >
  ): TicketRecord | null {
    const cur = this.getTicket(ticketId);
    if (!cur) return null;
    const next = { ...cur, ...patch };
    this.db
      .prepare(
        `UPDATE tickets SET
          status = ?, claimed_by_id = ?, claimed_by_name = ?, labels_json = ?,
          rating = ?, rating_comment = ?, last_activity_at = ?, warned_inactivity_at = ?, closed_at = ?
         WHERE id = ?`
      )
      .run(
        next.status,
        next.claimedById,
        next.claimedByName,
        JSON.stringify(next.labels),
        next.rating,
        next.ratingComment,
        next.lastActivityAt,
        next.warnedInactivityAt,
        next.closedAt,
        ticketId
      );
    return next;
  }

  addTicketMessage(msg: Omit<TicketMessageRecord, "id" | "createdAt"> & { id?: string; createdAt?: string }): TicketMessageRecord {
    const id = msg.id ?? `tm-${crypto.randomUUID().slice(0, 10)}`;
    const createdAt = msg.createdAt ?? new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO ticket_messages (
          id, ticket_id, guild_id, author_id, author_name, author_avatar, is_staff, content, attachments_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        msg.ticketId,
        msg.guildId,
        msg.authorId,
        msg.authorName,
        msg.authorAvatar,
        msg.isStaff ? 1 : 0,
        msg.content,
        JSON.stringify(msg.attachments),
        createdAt
      );
    this.db
      .prepare("UPDATE tickets SET last_activity_at = ?, warned_inactivity_at = NULL WHERE id = ?")
      .run(createdAt, msg.ticketId);
    return { ...msg, id, createdAt };
  }

  listTicketMessages(ticketId: string): TicketMessageRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC")
      .all(ticketId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      ticketId: String(r.ticket_id),
      guildId: String(r.guild_id),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      authorAvatar: r.author_avatar ? String(r.author_avatar) : null,
      isStaff: Boolean(r.is_staff),
      content: String(r.content),
      attachments: JSON.parse(String(r.attachments_json || "[]")),
      createdAt: String(r.created_at),
    }));
  }

  createTicketShareLink(ticketId: string, guildId: string, createdBy: string, hours = 24): { token: string; expiresAt: string } {
    const token = crypto.randomBytes(16).toString("hex");
    const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();
    this.db
      .prepare(
        "INSERT INTO ticket_share_links (token, ticket_id, guild_id, created_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .run(token, ticketId, guildId, createdBy, expiresAt, new Date().toISOString());
    return { token, expiresAt };
  }

  getTicketShareLink(token: string): { ticketId: string; guildId: string; expiresAt: string } | null {
    const r = this.db.prepare("SELECT * FROM ticket_share_links WHERE token = ?").get(token) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    if (String(r.expires_at) < new Date().toISOString()) return null;
    return { ticketId: String(r.ticket_id), guildId: String(r.guild_id), expiresAt: String(r.expires_at) };
  }

  getTicketPublicStats(guildId: string): { averageRating: number; ratedCount: number; totalClosed: number } {
    const row = this.db
      .prepare(
        `SELECT AVG(rating) as avg_r, COUNT(rating) as cnt_r,
                SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed_cnt
         FROM tickets WHERE guild_id = ?`
      )
      .get(guildId) as { avg_r: number | null; cnt_r: number; closed_cnt: number | null } | undefined;
    return {
      averageRating: row?.avg_r ? Number(Number(row.avg_r).toFixed(1)) : 5.0,
      ratedCount: Number(row?.cnt_r ?? 0),
      totalClosed: Number(row?.closed_cnt ?? 0),
    };
  }

  purgeExpiredTranscripts(guildId: string, retentionDays: number): number {
    if (retentionDays <= 0) return 0;
    const cutoff = new Date(Date.now() - retentionDays * 86400_000).toISOString();
    const oldTickets = this.db
      .prepare("SELECT id FROM tickets WHERE guild_id = ? AND status = 'closed' AND closed_at IS NOT NULL AND closed_at < ?")
      .all(guildId, cutoff) as Array<{ id: string }>;
    for (const t of oldTickets) {
      this.db.prepare("DELETE FROM ticket_messages WHERE ticket_id = ?").run(t.id);
    }
    return oldTickets.length;
  }

  // ---- AFK & Hiatus ----
  getAfk(guildId: string, userId: string): MemberAfkRecord | null {
    const r = this.db
      .prepare("SELECT * FROM member_afk WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      mode: r.mode === "hiatus" ? "hiatus" : "afk",
      reason: String(r.reason),
      expiresAt: r.expires_at ? String(r.expires_at) : null,
      leftMessages: JSON.parse(String(r.left_messages_json || "[]")),
      createdAt: String(r.created_at),
    };
  }

  setAfk(guildId: string, userId: string, mode: "afk" | "hiatus", reason: string, expiresAt: string | null = null): MemberAfkRecord {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO member_afk (guild_id, user_id, mode, reason, expires_at, left_messages_json, created_at)
         VALUES (?, ?, ?, ?, ?, '[]', ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET
           mode = excluded.mode, reason = excluded.reason, expires_at = excluded.expires_at, created_at = excluded.created_at`
      )
      .run(guildId, userId, mode, reason.slice(0, 200), expiresAt, now);
    return this.getAfk(guildId, userId)!;
  }

  addHiatusNote(guildId: string, targetUserId: string, fromId: string, fromName: string, content: string): boolean {
    const cur = this.getAfk(guildId, targetUserId);
    if (!cur) return false;
    cur.leftMessages.push({
      fromId,
      fromName,
      content: content.slice(0, 240),
      createdAt: new Date().toISOString(),
    });
    this.db
      .prepare("UPDATE member_afk SET left_messages_json = ? WHERE guild_id = ? AND user_id = ?")
      .run(JSON.stringify(cur.leftMessages.slice(-20)), guildId, targetUserId);
    return true;
  }

  clearAfk(guildId: string, userId: string): MemberAfkRecord | null {
    const existing = this.getAfk(guildId, userId);
    if (existing) {
      this.db.prepare("DELETE FROM member_afk WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
    }
    return existing;
  }

  // ---- Reminders & Bookmarks ----
  createReminder(guildId: string, userId: string, channelId: string | null, message: string, remindAt: string): string {
    const id = `rem-${crypto.randomUUID().slice(0, 8)}`;
    this.db
      .prepare(
        "INSERT INTO member_reminders (id, guild_id, user_id, channel_id, message, remind_at, delivered, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)"
      )
      .run(id, guildId, userId, channelId, message.slice(0, 300), remindAt, new Date().toISOString());
    return id;
  }

  listDueReminders(nowIso: string): Array<{ id: string; guildId: string; userId: string; channelId: string | null; message: string }> {
    const rows = this.db
      .prepare("SELECT * FROM member_reminders WHERE delivered = 0 AND remind_at <= ? LIMIT 30")
      .all(nowIso) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      channelId: r.channel_id ? String(r.channel_id) : null,
      message: String(r.message),
    }));
  }

  markReminderDelivered(id: string): void {
    this.db.prepare("UPDATE member_reminders SET delivered = 1 WHERE id = ?").run(id);
  }

  addBookmark(input: {
    guildId: string;
    userId: string;
    channelId: string;
    messageId: string;
    authorName: string;
    content: string;
    jumpUrl: string;
  }): string {
    const id = `bmk-${crypto.randomUUID().slice(0, 8)}`;
    this.db
      .prepare(
        `INSERT INTO member_bookmarks (id, guild_id, user_id, channel_id, message_id, author_name, content, jump_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.guildId,
        input.userId,
        input.channelId,
        input.messageId,
        input.authorName,
        input.content.slice(0, 1000),
        input.jumpUrl,
        new Date().toISOString()
      );
    return id;
  }

  // ---- Wave 2B: Member Profiles, Guestbook, Duos, Boosters, Nick History, Time Capsules & Quotes ----
  nextMemberNumber(guildId: string): number {
    const row = this.db
      .prepare("SELECT COALESCE(MAX(member_number), 0) as m FROM member_profiles WHERE guild_id = ?")
      .get(guildId) as { m: number };
    return Number(row?.m ?? 0) + 1;
  }

  private mapProfile(r: Record<string, unknown>) {
    return {
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username),
      displayName: String(r.display_name),
      avatarUrl: String(r.avatar_url || ""),
      memberNumber: Number(r.member_number || 1),
      bio: String(r.bio || ""),
      introAnswers: JSON.parse(String(r.intro_answers_json || "{}")) as Record<string, string>,
      socialLinks: JSON.parse(String(r.social_links_json || "{}")) as Record<string, string>,
      selectedBadges: JSON.parse(String(r.selected_badges_json || "[]")) as string[],
      unlockedBadges: JSON.parse(String(r.unlocked_badges_json || "[]")) as string[],
      cardThemeId: String(r.card_theme_id || "theme-indigo"),
      headerAccent: String(r.header_accent || ""),
      customSignature: String(r.custom_signature || ""),
      favoriteSong: r.favorite_song_json ? (JSON.parse(String(r.favorite_song_json)) as { title: string; artist: string; url: string }) : null,
      birthdayMd: r.birthday_md ? String(r.birthday_md) : null,
      birthdayOptIn: Boolean(r.birthday_opt_in),
      guestbookEnabled: Boolean(r.guestbook_enabled),
      spotlightOptIn: Boolean(r.spotlight_opt_in),
      savedRoles: JSON.parse(String(r.saved_roles_json || "[]")) as string[],
      joinedAt: String(r.joined_at),
      updatedAt: String(r.updated_at),
      isDemo: Boolean(r.is_demo),
    };
  }

  getProfile(guildId: string, userId: string) {
    const r = this.db
      .prepare("SELECT * FROM member_profiles WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    return r ? this.mapProfile(r) : null;
  }

  upsertProfile(input: {
    guildId: string;
    userId: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
    bio?: string;
    introAnswers?: Record<string, string>;
    socialLinks?: Record<string, string>;
    selectedBadges?: string[];
    unlockedBadges?: string[];
    cardThemeId?: string;
    headerAccent?: string;
    customSignature?: string;
    favoriteSong?: { title: string; artist: string; url: string } | null;
    birthdayMd?: string | null;
    birthdayOptIn?: boolean;
    guestbookEnabled?: boolean;
    spotlightOptIn?: boolean;
    joinedAt?: string;
  }) {
    const existing = this.getProfile(input.guildId, input.userId);
    const now = new Date().toISOString();
    const memberNumber = existing?.memberNumber ?? this.nextMemberNumber(input.guildId);
    const merged = {
      username: input.username || existing?.username || "member",
      displayName: input.displayName || existing?.displayName || input.username,
      avatarUrl: input.avatarUrl ?? existing?.avatarUrl ?? "",
      bio: input.bio !== undefined ? input.bio.slice(0, 280) : (existing?.bio ?? ""),
      introAnswers: input.introAnswers ?? existing?.introAnswers ?? {},
      socialLinks: input.socialLinks ?? existing?.socialLinks ?? {},
      selectedBadges: (input.selectedBadges ?? existing?.selectedBadges ?? []).slice(0, 5),
      unlockedBadges: Array.from(new Set(input.unlockedBadges ?? existing?.unlockedBadges ?? [])),
      cardThemeId: input.cardThemeId ?? existing?.cardThemeId ?? "theme-indigo",
      headerAccent: input.headerAccent ?? existing?.headerAccent ?? "",
      customSignature: input.customSignature !== undefined ? input.customSignature.slice(0, 100) : (existing?.customSignature ?? ""),
      favoriteSong: input.favoriteSong !== undefined ? input.favoriteSong : (existing?.favoriteSong ?? null),
      birthdayMd: input.birthdayMd !== undefined ? input.birthdayMd : (existing?.birthdayMd ?? null),
      birthdayOptIn: input.birthdayOptIn ?? existing?.birthdayOptIn ?? true,
      guestbookEnabled: input.guestbookEnabled ?? existing?.guestbookEnabled ?? true,
      spotlightOptIn: input.spotlightOptIn ?? existing?.spotlightOptIn ?? true,
      joinedAt: input.joinedAt ?? existing?.joinedAt ?? now,
    };

    this.db
      .prepare(
        `INSERT INTO member_profiles (
          guild_id, user_id, username, display_name, avatar_url, member_number, bio,
          intro_answers_json, social_links_json, selected_badges_json, unlocked_badges_json,
          card_theme_id, header_accent, custom_signature, favorite_song_json, birthday_md,
          birthday_opt_in, guestbook_enabled, spotlight_opt_in, joined_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(guild_id, user_id) DO UPDATE SET
          username = excluded.username,
          display_name = excluded.display_name,
          avatar_url = excluded.avatar_url,
          bio = excluded.bio,
          intro_answers_json = excluded.intro_answers_json,
          social_links_json = excluded.social_links_json,
          selected_badges_json = excluded.selected_badges_json,
          unlocked_badges_json = excluded.unlocked_badges_json,
          card_theme_id = excluded.card_theme_id,
          header_accent = excluded.header_accent,
          custom_signature = excluded.custom_signature,
          favorite_song_json = excluded.favorite_song_json,
          birthday_md = excluded.birthday_md,
          birthday_opt_in = excluded.birthday_opt_in,
          guestbook_enabled = excluded.guestbook_enabled,
          spotlight_opt_in = excluded.spotlight_opt_in,
          updated_at = excluded.updated_at`
      )
      .run(
        input.guildId,
        input.userId,
        merged.username,
        merged.displayName,
        merged.avatarUrl,
        memberNumber,
        merged.bio,
        JSON.stringify(merged.introAnswers),
        JSON.stringify(merged.socialLinks),
        JSON.stringify(merged.selectedBadges),
        JSON.stringify(merged.unlockedBadges),
        merged.cardThemeId,
        merged.headerAccent,
        merged.customSignature,
        merged.favoriteSong ? JSON.stringify(merged.favoriteSong) : null,
        merged.birthdayMd,
        merged.birthdayOptIn ? 1 : 0,
        merged.guestbookEnabled ? 1 : 0,
        merged.spotlightOptIn ? 1 : 0,
        merged.joinedAt,
        now
      );
    return this.getProfile(input.guildId, input.userId)!;
  }

  resetProfileCustomization(guildId: string, userId: string) {
    this.db
      .prepare(
        `UPDATE member_profiles SET bio = '', intro_answers_json = '{}', social_links_json = '{}',
         card_theme_id = 'theme-indigo', header_accent = '', custom_signature = '', favorite_song_json = NULL,
         updated_at = ? WHERE guild_id = ? AND user_id = ?`
      )
      .run(new Date().toISOString(), guildId, userId);
    return this.getProfile(guildId, userId);
  }

  listProfiles(guildId: string, limit = 50) {
    const rows = this.db
      .prepare("SELECT * FROM member_profiles WHERE guild_id = ? ORDER BY updated_at DESC LIMIT ?")
      .all(guildId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapProfile(r));
  }

  listBirthdaysByMonthDay(guildId: string, md: string) {
    const rows = this.db
      .prepare("SELECT * FROM member_profiles WHERE guild_id = ? AND birthday_md = ? AND birthday_opt_in = 1")
      .all(guildId, md) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapProfile(r));
  }

  listUpcomingBirthdays(guildId: string) {
    const rows = this.db
      .prepare("SELECT * FROM member_profiles WHERE guild_id = ? AND birthday_md IS NOT NULL AND birthday_opt_in = 1 ORDER BY birthday_md ASC LIMIT 30")
      .all(guildId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapProfile(r));
  }

  // ---- Guestbook & Wish Wall ----
  addGuestbookEntry(input: {
    guildId: string;
    targetUserId: string;
    authorId: string;
    authorName: string;
    authorAvatar?: string;
    message: string;
    kind?: "guestbook" | "wish";
  }) {
    const id = `gb-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO profile_guestbook (id, guild_id, target_user_id, author_id, author_name, author_avatar, message, liked, owner_reply, kind, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`
      )
      .run(
        id,
        input.guildId,
        input.targetUserId,
        input.authorId,
        input.authorName,
        input.authorAvatar || "",
        input.message.slice(0, 300),
        input.kind || "guestbook",
        now
      );
    return { id, ...input, liked: false, ownerReply: null, createdAt: now };
  }

  listGuestbookEntries(guildId: string, targetUserId: string, kind: "guestbook" | "wish" = "guestbook") {
    const rows = this.db
      .prepare("SELECT * FROM profile_guestbook WHERE guild_id = ? AND target_user_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 40")
      .all(guildId, targetUserId, kind) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      targetUserId: String(r.target_user_id),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      authorAvatar: String(r.author_avatar || ""),
      message: String(r.message),
      liked: Boolean(r.liked),
      ownerReply: r.owner_reply ? String(r.owner_reply) : null,
      kind: String(r.kind),
      createdAt: String(r.created_at),
    }));
  }

  updateGuestbookEntry(id: string, targetUserId: string, patch: { liked?: boolean; ownerReply?: string | null }) {
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (patch.liked !== undefined) {
      sets.push("liked = ?");
      vals.push(patch.liked ? 1 : 0);
    }
    if (patch.ownerReply !== undefined) {
      sets.push("owner_reply = ?");
      vals.push(patch.ownerReply ? patch.ownerReply.slice(0, 240) : null);
    }
    if (sets.length === 0) return;
    vals.push(id, targetUserId);
    this.db.prepare(`UPDATE profile_guestbook SET ${sets.join(", ")} WHERE id = ? AND target_user_id = ?`).run(...(vals as any[]));
  }

  deleteGuestbookEntry(id: string, userId: string): boolean {
    const res = this.db
      .prepare("DELETE FROM profile_guestbook WHERE id = ? AND (target_user_id = ? OR author_id = ?)")
      .run(id, userId, userId);
    return Number(res.changes) > 0;
  }

  // ---- Bestie / Duo ----
  createDuoInvite(guildId: string, userA: string, userAName: string, userB: string, userBName: string, caption = "Bestie Duo") {
    const id = `duo-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO member_duos (id, guild_id, user_a, user_b, user_a_name, user_b_name, caption, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .run(id, guildId, userA, userB, userAName, userBName, caption.slice(0, 80), now);
    return { id, guildId, userA, userB, userAName, userBName, caption, status: "pending", createdAt: now };
  }

  acceptDuoInvite(id: string, userB: string): boolean {
    const res = this.db
      .prepare("UPDATE member_duos SET status = 'active' WHERE id = ? AND user_b = ? AND status = 'pending'")
      .run(id, userB);
    return Number(res.changes) > 0;
  }

  getUserDuo(guildId: string, userId: string) {
    const r = this.db
      .prepare("SELECT * FROM member_duos WHERE guild_id = ? AND (user_a = ? OR user_b = ?) AND status IN ('active', 'pending') ORDER BY created_at DESC LIMIT 1")
      .get(guildId, userId, userId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      guildId: String(r.guild_id),
      userA: String(r.user_a),
      userB: String(r.user_b),
      userAName: String(r.user_a_name),
      userBName: String(r.user_b_name),
      caption: String(r.caption),
      status: String(r.status),
      createdAt: String(r.created_at),
    };
  }

  unlinkDuo(guildId: string, userId: string): boolean {
    const res = this.db
      .prepare("DELETE FROM member_duos WHERE guild_id = ? AND (user_a = ? OR user_b = ?)")
      .run(guildId, userId, userId);
    return Number(res.changes) > 0;
  }

  // ---- Booster Custom Roles & Archive ----
  private mapBooster(r: Record<string, unknown>) {
    return {
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username || ""),
      avatarUrl: String(r.avatar_url || ""),
      roleId: r.role_id ? String(r.role_id) : null,
      roleName: String(r.role_name || "Custom Booster"),
      colorPrimary: String(r.color_primary || "#7C83FD"),
      colorSecondary: String(r.color_secondary || "#E879F9"),
      iconUrl: r.icon_url ? String(r.icon_url) : null,
      sharedUserIds: JSON.parse(String(r.shared_user_ids_json || "[]")) as string[],
      autoReactEmoji: r.auto_react_emoji ? String(r.auto_react_emoji) : null,
      boostSince: r.boost_since ? String(r.boost_since) : null,
      graceUntil: r.grace_until ? String(r.grace_until) : null,
      archived: r.archived_json ? (JSON.parse(String(r.archived_json)) as Record<string, unknown>) : null,
      updatedAt: String(r.updated_at),
      isDemo: Boolean(r.is_demo),
    };
  }

  getBoosterRole(guildId: string, userId: string) {
    const r = this.db
      .prepare("SELECT * FROM booster_roles WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    return r ? this.mapBooster(r) : null;
  }

  upsertBoosterRole(input: {
    guildId: string;
    userId: string;
    username?: string;
    avatarUrl?: string;
    roleId?: string | null;
    roleName?: string;
    colorPrimary?: string;
    colorSecondary?: string;
    iconUrl?: string | null;
    sharedUserIds?: string[];
    autoReactEmoji?: string | null;
    boostSince?: string | null;
    graceUntil?: string | null;
    archived?: Record<string, unknown> | null;
  }) {
    const cur = this.getBoosterRole(input.guildId, input.userId);
    const now = new Date().toISOString();
    const m = {
      username: input.username ?? cur?.username ?? "",
      avatarUrl: input.avatarUrl ?? cur?.avatarUrl ?? "",
      roleId: input.roleId !== undefined ? input.roleId : (cur?.roleId ?? null),
      roleName: input.roleName ?? cur?.roleName ?? "Custom Booster",
      colorPrimary: input.colorPrimary ?? cur?.colorPrimary ?? "#7C83FD",
      colorSecondary: input.colorSecondary ?? cur?.colorSecondary ?? "#E879F9",
      iconUrl: input.iconUrl !== undefined ? input.iconUrl : (cur?.iconUrl ?? null),
      sharedUserIds: input.sharedUserIds ?? cur?.sharedUserIds ?? [],
      autoReactEmoji: input.autoReactEmoji !== undefined ? input.autoReactEmoji : (cur?.autoReactEmoji ?? null),
      boostSince: input.boostSince !== undefined ? input.boostSince : (cur?.boostSince ?? now),
      graceUntil: input.graceUntil !== undefined ? input.graceUntil : (cur?.graceUntil ?? null),
      archived: input.archived !== undefined ? input.archived : (cur?.archived ?? null),
    };
    this.db
      .prepare(
        `INSERT INTO booster_roles (
          guild_id, user_id, username, avatar_url, role_id, role_name, color_primary, color_secondary,
          icon_url, shared_user_ids_json, auto_react_emoji, boost_since, grace_until, archived_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(guild_id, user_id) DO UPDATE SET
          username = excluded.username,
          avatar_url = excluded.avatar_url,
          role_id = excluded.role_id,
          role_name = excluded.role_name,
          color_primary = excluded.color_primary,
          color_secondary = excluded.color_secondary,
          icon_url = excluded.icon_url,
          shared_user_ids_json = excluded.shared_user_ids_json,
          auto_react_emoji = excluded.auto_react_emoji,
          boost_since = excluded.boost_since,
          grace_until = excluded.grace_until,
          archived_json = excluded.archived_json,
          updated_at = excluded.updated_at`
      )
      .run(
        input.guildId,
        input.userId,
        m.username,
        m.avatarUrl,
        m.roleId,
        m.roleName,
        m.colorPrimary,
        m.colorSecondary,
        m.iconUrl,
        JSON.stringify(m.sharedUserIds),
        m.autoReactEmoji,
        m.boostSince,
        m.graceUntil,
        m.archived ? JSON.stringify(m.archived) : null,
        now
      );
    return this.getBoosterRole(input.guildId, input.userId)!;
  }

  listBoosterRoles(guildId: string) {
    const rows = this.db
      .prepare("SELECT * FROM booster_roles WHERE guild_id = ? ORDER BY boost_since ASC")
      .all(guildId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapBooster(r));
  }

  // ---- Nickname History ----
  getNickHistory(guildId: string, userId: string): { originalNick: string; history: string[] } {
    const r = this.db
      .prepare("SELECT * FROM nick_history WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    if (!r) return { originalNick: "", history: [] };
    return {
      originalNick: String(r.original_nick || ""),
      history: JSON.parse(String(r.history_json || "[]")),
    };
  }

  pushNickHistory(guildId: string, userId: string, originalNick: string, appliedNick: string) {
    const cur = this.getNickHistory(guildId, userId);
    const orig = cur.originalNick || originalNick;
    const history = [appliedNick, ...cur.history.filter((h) => h !== appliedNick)].slice(0, 3);
    this.db
      .prepare(
        `INSERT INTO nick_history (guild_id, user_id, original_nick, history_json, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET
           original_nick = excluded.original_nick,
           history_json = excluded.history_json,
           updated_at = excluded.updated_at`
      )
      .run(guildId, userId, orig, JSON.stringify(history), new Date().toISOString());
    return { originalNick: orig, history };
  }

  // ---- Time Capsules ----
  createTimeCapsule(guildId: string, userId: string, username: string, message: string, deliverAt: string) {
    const id = `cap-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO time_capsules (id, guild_id, user_id, username, message, deliver_at, delivered_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`
      )
      .run(id, guildId, userId, username, message.slice(0, 800), deliverAt, now);
    return { id, guildId, userId, username, message, deliverAt, deliveredAt: null, createdAt: now };
  }

  listUserCapsules(guildId: string, userId: string) {
    const rows = this.db
      .prepare("SELECT * FROM time_capsules WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 20")
      .all(guildId, userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username),
      message: String(r.message),
      deliverAt: String(r.deliver_at),
      deliveredAt: r.delivered_at ? String(r.delivered_at) : null,
      createdAt: String(r.created_at),
    }));
  }

  listDueCapsules(nowIso: string) {
    const rows = this.db
      .prepare("SELECT * FROM time_capsules WHERE delivered_at IS NULL AND deliver_at <= ? LIMIT 20")
      .all(nowIso) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username),
      message: String(r.message),
      deliverAt: String(r.deliver_at),
      createdAt: String(r.created_at),
    }));
  }

  markCapsuleDelivered(id: string): void {
    this.db.prepare("UPDATE time_capsules SET delivered_at = ? WHERE id = ?").run(new Date().toISOString(), id);
  }

  // ---- Community Quotes ----
  createQuote(input: {
    guildId: string;
    authorId: string;
    authorName: string;
    authorAvatar?: string;
    content: string;
    quotedById: string;
    quotedByName: string;
  }) {
    const id = `qt-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO community_quotes (id, guild_id, author_id, author_name, author_avatar, content, quoted_by_id, quoted_by_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.guildId,
        input.authorId,
        input.authorName,
        input.authorAvatar || "",
        input.content.slice(0, 320),
        input.quotedById,
        input.quotedByName,
        now
      );
    return { id, ...input, createdAt: now };
  }

  listQuotes(guildId: string, limit = 30) {
    const rows = this.db
      .prepare("SELECT * FROM community_quotes WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?")
      .all(guildId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      authorAvatar: String(r.author_avatar || ""),
      content: String(r.content),
      quotedById: String(r.quoted_by_id),
      quotedByName: String(r.quoted_by_name),
      createdAt: String(r.created_at),
    }));
  }

  deleteQuote(id: string, guildId: string): boolean {
    const res = this.db.prepare("DELETE FROM community_quotes WHERE id = ? AND guild_id = ?").run(id, guildId);
    return Number(res.changes) > 0;
  }

  // ---- Wave 2C: Giveaways, Showcase, Passport, Memories, Playlist, Recs, Lore, Shoutouts, Skills, Wishlist & Timeline ----
  createGiveaway(input: {
    guildId: string;
    channelId: string;
    messageId?: string | null;
    hostId: string;
    prize: string;
    description?: string;
    winnersCount?: number;
    requiredRoleId?: string | null;
    boosterBonus?: number;
    endsAt: string;
  }) {
    const id = `gw-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO giveaways (
          id, guild_id, channel_id, message_id, host_id, prize, description, winners_count,
          required_role_id, booster_bonus, ends_at, status, winner_ids_json, claimed_ids_json,
          total_entries, bonus_entries, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', '[]', '[]', 0, 0, ?)`
      )
      .run(
        id,
        input.guildId,
        input.channelId,
        input.messageId || null,
        input.hostId,
        input.prize.slice(0, 140),
        (input.description || "").slice(0, 400),
        Math.max(1, input.winnersCount ?? 1),
        input.requiredRoleId || null,
        Math.max(1, input.boosterBonus ?? 2),
        input.endsAt,
        now
      );
    return this.getGiveaway(id)!;
  }

  private mapGiveaway(r: Record<string, unknown>) {
    return {
      id: String(r.id),
      guildId: String(r.guild_id),
      channelId: String(r.channel_id),
      messageId: r.message_id ? String(r.message_id) : null,
      hostId: String(r.host_id),
      prize: String(r.prize),
      description: String(r.description || ""),
      winnersCount: Number(r.winners_count || 1),
      requiredRoleId: r.required_role_id ? String(r.required_role_id) : null,
      boosterBonus: Number(r.booster_bonus || 2),
      endsAt: String(r.ends_at),
      status: String(r.status),
      winnerIds: JSON.parse(String(r.winner_ids_json || "[]")) as string[],
      claimedIds: JSON.parse(String(r.claimed_ids_json || "[]")) as string[],
      totalEntries: Number(r.total_entries || 0),
      bonusEntries: Number(r.bonus_entries || 0),
      createdAt: String(r.created_at),
    };
  }

  getGiveaway(id: string) {
    const r = this.db.prepare("SELECT * FROM giveaways WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return r ? this.mapGiveaway(r) : null;
  }

  listGiveaways(guildId: string, activeOnly = false) {
    const sql = activeOnly
      ? "SELECT * FROM giveaways WHERE guild_id = ? AND status = 'active' ORDER BY ends_at ASC"
      : "SELECT * FROM giveaways WHERE guild_id = ? ORDER BY created_at DESC LIMIT 30";
    return (this.db.prepare(sql).all(guildId) as Array<Record<string, unknown>>).map((r) => this.mapGiveaway(r));
  }

  listDueGiveaways(nowIso: string) {
    const rows = this.db
      .prepare("SELECT * FROM giveaways WHERE status = 'active' AND ends_at <= ? LIMIT 20")
      .all(nowIso) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapGiveaway(r));
  }

  joinGiveaway(giveawayId: string, userId: string, weight = 1): { joined: boolean; totalEntries: number } {
    const existing = this.db
      .prepare("SELECT weight FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?")
      .get(giveawayId, userId);
    if (existing) {
      const gw = this.getGiveaway(giveawayId);
      return { joined: false, totalEntries: gw?.totalEntries ?? 0 };
    }
    this.db
      .prepare("INSERT INTO giveaway_entries (giveaway_id, user_id, weight, created_at) VALUES (?, ?, ?, ?)")
      .run(giveawayId, userId, Math.max(1, weight), new Date().toISOString());
    const bonus = Math.max(0, weight - 1);
    this.db
      .prepare("UPDATE giveaways SET total_entries = total_entries + 1, bonus_entries = bonus_entries + ? WHERE id = ?")
      .run(bonus, giveawayId);
    return { joined: true, totalEntries: this.getGiveaway(giveawayId)?.totalEntries ?? 1 };
  }

  drawGiveawayWinners(giveawayId: string): { winnerIds: string[]; totalParticipants: number; totalTickets: number } {
    const gw = this.getGiveaway(giveawayId);
    if (!gw) return { winnerIds: [], totalParticipants: 0, totalTickets: 0 };
    const entries = this.db
      .prepare("SELECT user_id, weight FROM giveaway_entries WHERE giveaway_id = ?")
      .all(giveawayId) as Array<{ user_id: string; weight: number }>;

    const pool: string[] = [];
    for (const e of entries) {
      for (let i = 0; i < Math.max(1, Number(e.weight)); i++) pool.push(String(e.user_id));
    }

    const winners = new Set<string>();
    const target = Math.min(gw.winnersCount, entries.length);
    while (winners.size < target && pool.length > 0) {
      const pick = pool[Math.floor(Math.random() * pool.length)];
      winners.add(pick);
      for (let i = pool.length - 1; i >= 0; i--) {
        if (pool[i] === pick) pool.splice(i, 1);
      }
    }

    const winnerIds = Array.from(winners);
    this.db
      .prepare("UPDATE giveaways SET status = 'ended', winner_ids_json = ? WHERE id = ?")
      .run(JSON.stringify(winnerIds), giveawayId);
    return { winnerIds, totalParticipants: entries.length, totalTickets: entries.reduce((a, b) => a + Number(b.weight), 0) };
  }

  claimGiveawayPrize(giveawayId: string, userId: string): boolean {
    const gw = this.getGiveaway(giveawayId);
    if (!gw || !gw.winnerIds.includes(userId)) return false;
    if (!gw.claimedIds.includes(userId)) {
      gw.claimedIds.push(userId);
      this.db.prepare("UPDATE giveaways SET claimed_ids_json = ? WHERE id = ?").run(JSON.stringify(gw.claimedIds), giveawayId);
    }
    return true;
  }

  // ---- Showcase Posts ----
  createShowcasePost(input: {
    guildId: string;
    channelId: string;
    messageId: string;
    threadId?: string | null;
    authorId: string;
    authorName: string;
    title: string;
    category?: string;
    imageUrl?: string;
  }) {
    const id = `shw-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO showcase_posts (id, guild_id, channel_id, message_id, thread_id, author_id, author_name, title, category_tag, image_url, likes_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)`
      )
      .run(
        id,
        input.guildId,
        input.channelId,
        input.messageId,
        input.threadId || null,
        input.authorId,
        input.authorName,
        input.title.slice(0, 120),
        input.category || "Umum",
        input.imageUrl || "",
        now
      );
    return { id, ...input, likes: [] as string[], createdAt: now };
  }

  toggleShowcaseLike(id: string, userId: string): { liked: boolean; count: number; authorId: string; title: string } | null {
    const r = this.db.prepare("SELECT likes_json, author_id, title FROM showcase_posts WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    const likes = new Set<string>(JSON.parse(String(r.likes_json || "[]")));
    let liked = false;
    if (likes.has(userId)) {
      likes.delete(userId);
    } else {
      likes.add(userId);
      liked = true;
    }
    this.db.prepare("UPDATE showcase_posts SET likes_json = ? WHERE id = ?").run(JSON.stringify(Array.from(likes)), id);
    return { liked, count: likes.size, authorId: String(r.author_id), title: String(r.title) };
  }

  listShowcasePosts(guildId: string, category?: string, limit = 30) {
    const rows = (
      category
        ? this.db
            .prepare("SELECT * FROM showcase_posts WHERE guild_id = ? AND category_tag = ? ORDER BY created_at DESC LIMIT ?")
            .all(guildId, category, limit)
        : this.db.prepare("SELECT * FROM showcase_posts WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?").all(guildId, limit)
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      channelId: String(r.channel_id),
      messageId: String(r.message_id),
      threadId: r.thread_id ? String(r.thread_id) : null,
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      title: String(r.title),
      category: String(r.category_tag),
      imageUrl: String(r.image_url || ""),
      likes: JSON.parse(String(r.likes_json || "[]")) as string[],
      createdAt: String(r.created_at),
    }));
  }

  // ---- Event Passport ----
  claimPassportStamp(guildId: string, userId: string, stampId: string): boolean {
    const res = this.db
      .prepare("INSERT OR IGNORE INTO passport_claims (guild_id, user_id, stamp_id, claimed_at) VALUES (?, ?, ?, ?)")
      .run(guildId, userId, stampId, new Date().toISOString());
    return Number(res.changes) > 0;
  }

  listUserPassportStamps(guildId: string, userId: string): Array<{ stampId: string; claimedAt: string }> {
    const rows = this.db
      .prepare("SELECT stamp_id, claimed_at FROM passport_claims WHERE guild_id = ? AND user_id = ? ORDER BY claimed_at ASC")
      .all(guildId, userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({ stampId: String(r.stamp_id), claimedAt: String(r.claimed_at) }));
  }

  // ---- Wall of Memories (with SHA-256 anti-duplicate hash) ----
  createMemory(input: {
    guildId: string;
    authorId: string;
    authorName: string;
    imageUrl: string;
    imageHash?: string;
    caption: string;
    eventTag?: string;
    status?: "pending" | "approved";
  }): { ok: boolean; duplicate?: boolean; memory?: Record<string, unknown> } {
    if (input.imageHash) {
      const dup = this.db
        .prepare("SELECT id FROM community_memories WHERE guild_id = ? AND file_hash = ?")
        .get(input.guildId, input.imageHash);
      if (dup) return { ok: false, duplicate: true };
    }
    const id = `mem-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO community_memories (id, guild_id, author_id, author_name, image_url, file_hash, caption, event_tag, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.guildId,
        input.authorId,
        input.authorName,
        input.imageUrl,
        input.imageHash || null,
        input.caption.slice(0, 280),
        input.eventTag || "Umum",
        input.status || "pending",
        now
      );
    return { ok: true, memory: { id, ...input, status: input.status || "pending", createdAt: now } };
  }

  listMemories(guildId: string, opts?: { status?: string; eventTag?: string; authorId?: string; limit?: number }) {
    const conds = ["guild_id = ?"];
    const vals: unknown[] = [guildId];
    if (opts?.status) {
      conds.push("status = ?");
      vals.push(opts.status);
    }
    if (opts?.eventTag) {
      conds.push("event_tag = ?");
      vals.push(opts.eventTag);
    }
    if (opts?.authorId) {
      conds.push("author_id = ?");
      vals.push(opts.authorId);
    }
    vals.push(opts?.limit ?? 40);
    const rows = this.db
      .prepare(`SELECT * FROM community_memories WHERE ${conds.join(" AND ")} ORDER BY created_at DESC LIMIT ?`)
      .all(...(vals as any[])) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      imageUrl: String(r.image_url || ""),
      caption: String(r.caption),
      eventTag: String(r.event_tag || "Umum"),
      status: String(r.status),
      createdAt: String(r.created_at),
    }));
  }

  updateMemoryStatus(id: string, guildId: string, status: "approved" | "rejected"): void {
    this.db.prepare("UPDATE community_memories SET status = ? WHERE id = ? AND guild_id = ?").run(status, id, guildId);
  }

  deleteMemory(id: string, guildId: string, authorId?: string): boolean {
    const res = authorId
      ? this.db.prepare("DELETE FROM community_memories WHERE id = ? AND guild_id = ? AND author_id = ?").run(id, guildId, authorId)
      : this.db.prepare("DELETE FROM community_memories WHERE id = ? AND guild_id = ?").run(id, guildId);
    return Number(res.changes) > 0;
  }

  // ---- Community Playlist (#playlist) ----
  addPlaylistTrack(input: {
    guildId: string;
    authorId: string;
    authorName: string;
    url: string;
    title: string;
    artist?: string;
    coverUrl?: string;
    note?: string;
  }) {
    const id = `trk-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO playlist_tracks (id, guild_id, author_id, author_name, url, title, artist, cover_url, note, likes_json, is_featured_week, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 0, ?)`
      )
      .run(
        id,
        input.guildId,
        input.authorId,
        input.authorName,
        input.url,
        input.title.slice(0, 140),
        (input.artist || "Unknown Artist").slice(0, 100),
        input.coverUrl || "",
        (input.note || "").slice(0, 240),
        now
      );
    return { id, ...input, likes: [] as string[], isFeaturedWeek: false, createdAt: now };
  }

  listPlaylistTracks(guildId: string, limit = 40) {
    const rows = this.db
      .prepare("SELECT * FROM playlist_tracks WHERE guild_id = ? ORDER BY is_featured_week DESC, created_at DESC LIMIT ?")
      .all(guildId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      url: String(r.url),
      title: String(r.title),
      artist: String(r.artist || ""),
      coverUrl: String(r.cover_url || ""),
      note: String(r.note || ""),
      likes: JSON.parse(String(r.likes_json || "[]")) as string[],
      isFeaturedWeek: Boolean(r.is_featured_week),
      createdAt: String(r.created_at),
    }));
  }

  toggleTrackLike(id: string, userId: string): { liked: boolean; count: number } | null {
    const r = this.db.prepare("SELECT likes_json FROM playlist_tracks WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    const likes = new Set<string>(JSON.parse(String(r.likes_json || "[]")));
    let liked = false;
    if (likes.has(userId)) likes.delete(userId);
    else {
      likes.add(userId);
      liked = true;
    }
    this.db.prepare("UPDATE playlist_tracks SET likes_json = ? WHERE id = ?").run(JSON.stringify(Array.from(likes)), id);
    return { liked, count: likes.size };
  }

  setFeaturedTrack(guildId: string, trackId: string): void {
    this.db.prepare("UPDATE playlist_tracks SET is_featured_week = 0 WHERE guild_id = ?").run(guildId);
    this.db.prepare("UPDATE playlist_tracks SET is_featured_week = 1 WHERE id = ? AND guild_id = ?").run(trackId, guildId);
  }

  deletePlaylistTrack(id: string, guildId: string, authorId?: string): boolean {
    const res = authorId
      ? this.db.prepare("DELETE FROM playlist_tracks WHERE id = ? AND guild_id = ? AND author_id = ?").run(id, guildId, authorId)
      : this.db.prepare("DELETE FROM playlist_tracks WHERE id = ? AND guild_id = ?").run(id, guildId);
    return Number(res.changes) > 0;
  }

  // ---- Rak Rekomendasi (#rekomendasi) ----
  addRecommendation(input: {
    guildId: string;
    authorId: string;
    authorName: string;
    category: string;
    title: string;
    url?: string;
    coverUrl?: string;
    note?: string;
  }) {
    const id = `rec-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO community_recs (id, guild_id, author_id, author_name, category, title, url, cover_url, note, likes_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?)`
      )
      .run(
        id,
        input.guildId,
        input.authorId,
        input.authorName,
        input.category.slice(0, 40),
        input.title.slice(0, 120),
        input.url || "",
        input.coverUrl || "",
        (input.note || "").slice(0, 260),
        now
      );
    return { id, ...input, likes: [] as string[], createdAt: now };
  }

  listRecommendations(guildId: string, category?: string, limit = 40) {
    const rows = (
      category
        ? this.db
            .prepare("SELECT * FROM community_recs WHERE guild_id = ? AND category = ? ORDER BY created_at DESC LIMIT ?")
            .all(guildId, category, limit)
        : this.db.prepare("SELECT * FROM community_recs WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?").all(guildId, limit)
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      category: String(r.category),
      title: String(r.title),
      url: String(r.url || ""),
      coverUrl: String(r.cover_url || ""),
      note: String(r.note || ""),
      likes: JSON.parse(String(r.likes_json || "[]")) as string[],
      createdAt: String(r.created_at),
    }));
  }

  toggleRecLike(id: string, userId: string): { liked: boolean; count: number } | null {
    const r = this.db.prepare("SELECT likes_json FROM community_recs WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    const likes = new Set<string>(JSON.parse(String(r.likes_json || "[]")));
    let liked = false;
    if (likes.has(userId)) likes.delete(userId);
    else {
      likes.add(userId);
      liked = true;
    }
    this.db.prepare("UPDATE community_recs SET likes_json = ? WHERE id = ?").run(JSON.stringify(Array.from(likes)), id);
    return { liked, count: likes.size };
  }

  // ---- Kamus & Lore Server ----
  createLoreTerm(input: {
    guildId: string;
    term: string;
    definition: string;
    authorId: string;
    authorName: string;
    status?: "pending" | "approved";
  }) {
    const id = `lore-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO server_lore (id, guild_id, term, definition, author_id, author_name, status, views, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(id, input.guildId, input.term.slice(0, 80), input.definition.slice(0, 400), input.authorId, input.authorName, input.status || "pending", now);
    return { id, ...input, status: input.status || "pending", views: 0, createdAt: now };
  }

  listLoreTerms(guildId: string, status?: string, search?: string) {
    const conds = ["guild_id = ?"];
    const vals: unknown[] = [guildId];
    if (status) {
      conds.push("status = ?");
      vals.push(status);
    }
    if (search) {
      conds.push("(LOWER(term) LIKE ? OR LOWER(definition) LIKE ?)");
      const q = `%${search.toLowerCase()}%`;
      vals.push(q, q);
    }
    const rows = this.db
      .prepare(`SELECT * FROM server_lore WHERE ${conds.join(" AND ")} ORDER BY views DESC, term ASC LIMIT 60`)
      .all(...(vals as any[])) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      term: String(r.term),
      definition: String(r.definition),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      status: String(r.status),
      views: Number(r.views || 0),
      createdAt: String(r.created_at),
    }));
  }

  bumpLoreView(id: string): void {
    this.db.prepare("UPDATE server_lore SET views = views + 1 WHERE id = ?").run(id);
  }

  updateLoreStatus(id: string, guildId: string, status: "approved" | "rejected"): void {
    this.db.prepare("UPDATE server_lore SET status = ? WHERE id = ? AND guild_id = ?").run(status, id, guildId);
  }

  // ---- Papan Terima Kasih (Shoutouts & Testimonials) ----
  createShoutout(input: {
    guildId: string;
    fromUserId: string;
    fromUserName: string;
    toUserId?: string;
    toUserName: string;
    message: string;
    color?: string;
    status?: "pending" | "approved";
    isTestimonial?: boolean;
  }) {
    const id = `so-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO community_shoutouts (id, guild_id, from_user_id, from_user_name, to_user_id, to_user_name, message, color, status, is_testimonial, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.guildId,
        input.fromUserId,
        input.fromUserName,
        input.toUserId || "",
        input.toUserName.slice(0, 60),
        input.message.slice(0, 280),
        input.color || "#FEF08A",
        input.status || "approved",
        input.isTestimonial ? 1 : 0,
        now
      );
    return { id, ...input, createdAt: now };
  }

  listShoutouts(guildId: string, opts?: { status?: string; testimonialsOnly?: boolean }) {
    const conds = ["guild_id = ?"];
    const vals: unknown[] = [guildId];
    if (opts?.status) {
      conds.push("status = ?");
      vals.push(opts.status);
    }
    if (opts?.testimonialsOnly) {
      conds.push("is_testimonial = 1");
    }
    const rows = this.db
      .prepare(`SELECT * FROM community_shoutouts WHERE ${conds.join(" AND ")} ORDER BY created_at DESC LIMIT 40`)
      .all(...(vals as any[])) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      fromUserId: String(r.from_user_id),
      fromUserName: String(r.from_user_name),
      toUserId: String(r.to_user_id || ""),
      toUserName: String(r.to_user_name),
      message: String(r.message),
      color: String(r.color || "#FEF08A"),
      status: String(r.status),
      isTestimonial: Boolean(r.is_testimonial),
      createdAt: String(r.created_at),
    }));
  }

  // ---- Direktori "Bisa Bantu Apa?" ----
  upsertSkillEntry(guildId: string, userId: string, username: string, tags: string[], note: string) {
    const now = new Date().toISOString();
    this.db.prepare("DELETE FROM skill_entries WHERE guild_id = ? AND user_id = ?").run(guildId, userId);
    for (const tag of tags.slice(0, 6)) {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO skill_entries (guild_id, user_id, username, skill_tag, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(guildId, userId, username, tag.slice(0, 40), note.slice(0, 200), now);
    }
    return { guildId, userId, username, tags, note, updatedAt: now };
  }

  listSkillEntries(guildId: string, tag?: string) {
    const rows = this.db
      .prepare("SELECT * FROM skill_entries WHERE guild_id = ? ORDER BY created_at DESC LIMIT 120")
      .all(guildId) as Array<Record<string, unknown>>;
    const grouped = new Map<string, { guildId: string; userId: string; username: string; tags: string[]; note: string; updatedAt: string }>();
    for (const r of rows) {
      const uid = String(r.user_id);
      const cur = grouped.get(uid) ?? {
        guildId: String(r.guild_id),
        userId: uid,
        username: String(r.username),
        tags: [],
        note: String(r.note || ""),
        updatedAt: String(r.created_at),
      };
      cur.tags.push(String(r.skill_tag));
      grouped.set(uid, cur);
    }
    const list = Array.from(grouped.values());
    return tag ? list.filter((m) => m.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) : list;
  }

  // ---- Emoji & Sticker Wishlist (anti-duplicate + upvote) ----
  createWishlistItem(input: {
    guildId: string;
    authorId: string;
    authorName: string;
    kind: "emoji" | "sticker";
    name: string;
    imageUrl: string;
  }): { ok: boolean; duplicate?: boolean; item?: Record<string, unknown> } {
    const cleanName = input.name.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 32);
    const dup = this.db
      .prepare("SELECT id FROM asset_wishlist WHERE guild_id = ? AND LOWER(name) = ? AND status != 'rejected'")
      .get(input.guildId, cleanName);
    if (dup) return { ok: false, duplicate: true };
    const id = `wsh-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO asset_wishlist (id, guild_id, author_id, author_name, kind, name, image_url, upvotes_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
      )
      .run(id, input.guildId, input.authorId, input.authorName, input.kind, cleanName, input.imageUrl, JSON.stringify([input.authorId]), now);
    return { ok: true, item: { id, ...input, name: cleanName, votes: [input.authorId], status: "pending", createdAt: now } };
  }

  listWishlistItems(guildId: string) {
    const rows = this.db
      .prepare("SELECT * FROM asset_wishlist WHERE guild_id = ? ORDER BY created_at DESC LIMIT 50")
      .all(guildId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      kind: String(r.kind),
      name: String(r.name),
      imageUrl: String(r.image_url || ""),
      votes: JSON.parse(String(r.upvotes_json || "[]")) as string[],
      status: String(r.status),
      createdAt: String(r.created_at),
    }));
  }

  toggleWishlistVote(id: string, userId: string): { voted: boolean; count: number } | null {
    const r = this.db.prepare("SELECT upvotes_json FROM asset_wishlist WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    const votes = new Set<string>(JSON.parse(String(r.upvotes_json || "[]")));
    let voted = false;
    if (votes.has(userId)) votes.delete(userId);
    else {
      votes.add(userId);
      voted = true;
    }
    this.db.prepare("UPDATE asset_wishlist SET upvotes_json = ? WHERE id = ?").run(JSON.stringify(Array.from(votes)), id);
    return { voted, count: votes.size };
  }

  updateWishlistStatus(id: string, guildId: string, status: "approved" | "rejected"): void {
    this.db.prepare("UPDATE asset_wishlist SET status = ? WHERE id = ? AND guild_id = ?").run(status, id, guildId);
  }

  // ---- Server Journey Timeline ----
  addTimelineEvent(guildId: string, eventDate: string, title: string, description: string, kind: "milestone" | "event" | "anniversary" = "milestone") {
    const id = `tl-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO timeline_events (id, guild_id, event_date, title, description, kind, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, guildId, eventDate, title.slice(0, 100), description.slice(0, 300), kind, now);
    return { id, guildId, eventDate, title, description, kind, createdAt: now };
  }

  listTimelineEvents(guildId: string) {
    const rows = this.db
      .prepare("SELECT * FROM timeline_events WHERE guild_id = ? ORDER BY event_date DESC LIMIT 50")
      .all(guildId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      eventDate: String(r.event_date),
      title: String(r.title),
      description: String(r.description),
      kind: String(r.kind),
      createdAt: String(r.created_at),
    }));
  }

  // ---- Wave 2D: Unified Admin Inbox Drafts, Countdown Reminders & Pulse Check ----
  createInboxDraft(input: {
    guildId: string;
    kind: string;
    title: string;
    summary?: string;
    payload?: Record<string, unknown>;
    status?: "pending" | "approved" | "published" | "rejected";
  }) {
    const id = `drf-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO admin_inbox_drafts (id, guild_id, kind, title, summary, payload_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.guildId,
        input.kind,
        input.title.slice(0, 140),
        (input.summary || "").slice(0, 400),
        JSON.stringify(input.payload || {}),
        input.status || "pending",
        now
      );
    return this.getInboxDraft(id)!;
  }

  private mapInboxDraft(r: Record<string, unknown>) {
    return {
      id: String(r.id),
      guildId: String(r.guild_id),
      kind: String(r.kind),
      title: String(r.title),
      summary: String(r.summary || ""),
      payload: JSON.parse(String(r.payload_json || "{}")) as Record<string, unknown>,
      status: String(r.status),
      dmRemindedAt: r.dm_reminded_at ? String(r.dm_reminded_at) : null,
      createdAt: String(r.created_at),
    };
  }

  getInboxDraft(id: string) {
    const r = this.db.prepare("SELECT * FROM admin_inbox_drafts WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    return r ? this.mapInboxDraft(r) : null;
  }

  listInboxDrafts(guildId: string, status?: string, limit = 50) {
    const rows = (
      status
        ? this.db
            .prepare("SELECT * FROM admin_inbox_drafts WHERE guild_id = ? AND status = ? ORDER BY created_at DESC LIMIT ?")
            .all(guildId, status, limit)
        : this.db
            .prepare("SELECT * FROM admin_inbox_drafts WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?")
            .all(guildId, limit)
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapInboxDraft(r));
  }

  updateInboxDraftStatus(id: string, guildId: string, status: "pending" | "approved" | "published" | "rejected"): void {
    this.db.prepare("UPDATE admin_inbox_drafts SET status = ? WHERE id = ? AND guild_id = ?").run(status, id, guildId);
  }

  markInboxDraftReminded(id: string): void {
    this.db.prepare("UPDATE admin_inbox_drafts SET dm_reminded_at = ? WHERE id = ?").run(new Date().toISOString(), id);
  }

  listUnremindedPendingDrafts() {
    const rows = this.db
      .prepare("SELECT * FROM admin_inbox_drafts WHERE status = 'pending' AND dm_reminded_at IS NULL LIMIT 20")
      .all() as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapInboxDraft(r));
  }

  // ---- Countdown Reminders ----
  subscribeCountdown(guildId: string, countdownId: string, userId: string): boolean {
    const res = this.db
      .prepare("INSERT OR IGNORE INTO countdown_reminders (guild_id, countdown_id, user_id, reminded, created_at) VALUES (?, ?, ?, 0, ?)")
      .run(guildId, countdownId, userId, new Date().toISOString());
    return Number(res.changes) > 0;
  }

  listCountdownSubscribers(guildId: string, countdownId: string): Array<{ userId: string; notified: boolean }> {
    const rows = this.db
      .prepare("SELECT user_id, reminded FROM countdown_reminders WHERE guild_id = ? AND countdown_id = ?")
      .all(guildId, countdownId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({ userId: String(r.user_id), notified: Boolean(r.reminded) }));
  }

  markCountdownNotified(guildId: string, countdownId: string, userId: string): void {
    this.db
      .prepare("UPDATE countdown_reminders SET reminded = 1 WHERE guild_id = ? AND countdown_id = ? AND user_id = ?")
      .run(guildId, countdownId, userId);
  }

  // ---- Community Pulse Check ----
  castPulseVote(guildId: string, pulseId: string, userId: string, optionKey: string): void {
    this.db
      .prepare(
        `INSERT INTO pulse_votes (guild_id, pulse_id, user_id, option_key, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, pulse_id, user_id) DO UPDATE SET option_key = excluded.option_key, created_at = excluded.created_at`
      )
      .run(guildId, pulseId, userId, optionKey, new Date().toISOString());
  }

  getPulseSummary(guildId: string, pulseId: string): { total: number; counts: Record<string, number> } {
    const rows = this.db
      .prepare("SELECT option_key, COUNT(*) as c FROM pulse_votes WHERE guild_id = ? AND pulse_id = ? GROUP BY option_key")
      .all(guildId, pulseId) as Array<{ option_key: string; c: number }>;
    const counts: Record<string, number> = {};
    let total = 0;
    for (const r of rows) {
      const cnt = Number(r.c);
      counts[String(r.option_key)] = cnt;
      total += cnt;
    }
    return { total, counts };
  }

  // ---- Public Metrics ----
  bumpMetric(guildId: string, field: "join_clicks" | "page_views" | "cards_generated"): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO public_metrics (guild_id, join_clicks, page_views, cards_generated, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(guild_id) DO UPDATE SET
           ${field} = public_metrics.${field} + 1,
           updated_at = excluded.updated_at`
      )
      .run(
        guildId,
        field === "join_clicks" ? 1 : 0,
        field === "page_views" ? 1 : 0,
        field === "cards_generated" ? 1 : 0,
        now
      );
  }

  getPublicMetrics(guildId: string): { joinClicks: number; pageViews: number; cardsGenerated: number } {
    const row = this.db.prepare("SELECT * FROM public_metrics WHERE guild_id = ?").get(guildId) as
      | Record<string, unknown>
      | undefined;
    return {
      joinClicks: Number(row?.join_clicks ?? 0),
      pageViews: Number(row?.page_views ?? 0),
      cardsGenerated: Number(row?.cards_generated ?? 0),
    };
  }

  // ---- Full Studio-Only Demo Seeder & 1-Click Clear Demo Data ----
  seedDemoData(guildId: string): { seeded: boolean; counts: Record<string, number> } {
    const existingDemo = this.db
      .prepare("SELECT COUNT(*) as c FROM member_profiles WHERE guild_id = ? AND is_demo = 1")
      .get(guildId) as { c: number };
    if (Number(existingDemo?.c ?? 0) > 0) {
      return { seeded: false, counts: {} };
    }

    const now = new Date();
    const iso = now.toISOString();
    const mdToday = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    // Demo Member Profiles
    this.db
      .prepare(
        `INSERT OR IGNORE INTO member_profiles (
          guild_id, user_id, username, display_name, avatar_url, member_number, bio,
          intro_answers_json, social_links_json, selected_badges_json, unlocked_badges_json,
          card_theme_id, header_accent, custom_signature, birthday_md, joined_at, updated_at, is_demo
        ) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        guildId,
        "demo-user-1",
        "naya_art",
        "Naya",
        12,
        "Suka gambar karakter & nongkrong sore di voice.",
        JSON.stringify({ nickname: "Naya", domicile: "Bandung · WIB", hobbies: "Ilustrasi, Genshin, Lo-Fi", funfact: "Bisa ngabisin 2 gelas es kopi sambil nge-sketch!" }),
        JSON.stringify({ Instagram: "@naya.draws", Spotify: "naya_lofi", Valorant: "Naya#IDN" }),
        JSON.stringify(["badge-og", "badge-booster", "badge-explorer"]),
        JSON.stringify(["badge-og", "badge-booster", "badge-explorer"]),
        "theme-pastel",
        "#C084FC",
        "Create softly, stay kind ✦",
        mdToday,
        new Date(Date.now() - 400 * 86400_000).toISOString(),
        iso
      );

    // Demo Booster Role
    this.db
      .prepare(
        `INSERT OR IGNORE INTO booster_roles (
          guild_id, user_id, username, role_name, color_primary, color_secondary,
          shared_user_ids_json, auto_react_emoji, boost_since, updated_at, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run(
        guildId,
        "demo-user-1",
        "Naya",
        "✦ Lavender Star",
        "#C084FC",
        "#F9A8D4",
        JSON.stringify(["demo-user-2"]),
        "🌸",
        new Date(Date.now() - 95 * 86400_000).toISOString(),
        iso
      );

    // Demo Ticket + Transcript
    const demoTicket = this.createTicket({
      guildId,
      categoryId: "cat-general",
      channelId: "demo-ticket-ch-1",
      ownerId: "demo-user-1",
      ownerName: "Naya",
      isDemo: true,
    });
    this.addTicketMessage({
      ticketId: demoTicket.id,
      guildId,
      authorId: "demo-user-1",
      authorName: "Naya",
      authorAvatar: null,
      isStaff: false,
      content: "Halo kak, mau tanya cara aktifin custom gradient role booster gimana ya?",
      attachments: [],
    });
    this.addTicketMessage({
      ticketId: demoTicket.id,
      guildId,
      authorId: "dev-owner",
      authorName: "Studio Owner",
      authorAvatar: null,
      isStaff: true,
      content: "Halo Naya! Kamu tinggal ketik `/booster` di Discord atau buka menu Booster Studio di Member Portal ya 💎",
      attachments: [],
    });
    this.updateTicket(demoTicket.id, {
      status: "closed",
      claimedById: "dev-owner",
      claimedByName: "Studio Owner",
      labels: ["Booster", "Selesai Cepat"],
      rating: 5,
      ratingComment: "Super cepat & ramah banget pelayanannya!",
      closedAt: iso,
    });

    // Demo Memory, Quote, Playlist, Recs, Lore, Shoutout, Timeline, Draft
    this.db
      .prepare(
        `INSERT INTO community_memories (id, guild_id, author_id, author_name, image_url, caption, event_tag, status, created_at, is_demo)
         VALUES (?, ?, ?, ?, '', ?, ?, 'approved', ?, 1)`
      )
      .run("demo-mem-1", guildId, "demo-user-1", "Naya", "Malam nobar perdana server — rame banget sampai 30 orang di voice!", "Nobar", iso);

    this.db
      .prepare(
        `INSERT INTO community_quotes (id, guild_id, author_id, author_name, content, quoted_by_id, quoted_by_name, created_at, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
      )
      .run("demo-qt-1", guildId, "demo-user-1", "Naya", "Katanya mau tidur jam 10, eh malah mabar sampai subuh.", "dev-owner", "Studio Owner", iso);

    this.db
      .prepare(
        `INSERT INTO playlist_tracks (id, guild_id, author_id, author_name, url, title, artist, cover_url, note, likes_json, is_featured_week, created_at, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, 1, ?, 1)`
      )
      .run(
        "demo-trk-1",
        guildId,
        "demo-user-1",
        "Naya",
        "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
        "Midnight Coffee Lo-Fi",
        "Merra Radio Collective",
        "Enak banget buat nemenin nugas atau gambar malam-malam ☕",
        JSON.stringify(["demo-user-1", "dev-owner"]),
        iso
      );

    this.db
      .prepare(
        `INSERT INTO community_recs (id, guild_id, author_id, author_name, category, title, url, cover_url, note, likes_json, created_at, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, 1)`
      )
      .run(
        "demo-rec-1",
        guildId,
        "demo-user-1",
        "Naya",
        "Film & Anime",
        "Frieren: Beyond Journey's End",
        "https://myanimelist.net/anime/52991",
        "Tenang, hangat, visualnya luar biasa bagus!",
        JSON.stringify(["demo-user-1"]),
        iso
      );

    this.db
      .prepare(
        `INSERT INTO server_lore (id, guild_id, term, definition, author_id, author_name, status, views, created_at, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, 'approved', 14, ?, 1)`
      )
      .run("demo-lore-1", guildId, "Wacana Jam 10", "Janji klasik member yang bilang mau tidur jam 10 malam tapi selalu lanjut mabar sampai jam 2 pagi.", "demo-user-1", "Naya", iso);

    this.db
      .prepare(
        `INSERT INTO community_shoutouts (id, guild_id, from_user_id, from_user_name, to_user_id, to_user_name, message, color, status, is_testimonial, created_at, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, '#FEF08A', 'approved', 1, ?, 1)`
      )
      .run("demo-so-1", guildId, "demo-user-1", "Naya", "dev-owner", "Tim Pengurus", "Server paling adem & ramah yang pernah aku ikutin, makasih udah bikin betah!", iso);

    this.db
      .prepare(
        `INSERT INTO timeline_events (id, guild_id, event_date, title, description, kind, created_at, is_demo)
         VALUES (?, ?, ?, ?, ?, 'milestone', ?, 1)`
      )
      .run("demo-tl-1", guildId, iso.slice(0, 10), "Peluncuran Fase 2 — Member Portal & Etalase Publik", "Komunitas kini punya Portal Member mandiri, Wall of Memories, & Channel Playlist!", iso);

    this.db
      .prepare(
        `INSERT INTO admin_inbox_drafts (id, guild_id, kind, title, summary, payload_json, status, created_at, is_demo)
         VALUES (?, ?, 'spotlight', ?, ?, ?, 'pending', ?, 1)`
      )
      .run(
        "demo-draft-1",
        guildId,
        "🌟 Draft Member Spotlight Minggu Ini: Naya",
        "Kandidat otomatis dari member opt-in yang sudah memiliki Intro Card.",
        JSON.stringify({ userId: "demo-user-1", displayName: "Naya", bio: "Suka gambar karakter & nongkrong sore di voice." }),
        iso
      );

    return {
      seeded: true,
      counts: { profiles: 1, tickets: 1, memories: 1, quotes: 1, tracks: 1, recs: 1, lore: 1, shoutouts: 1, drafts: 1 },
    };
  }

  clearDemoData(guildId: string): number {
    const tables = [
      "tickets",
      "member_profiles",
      "profile_guestbook",
      "member_duos",
      "booster_roles",
      "time_capsules",
      "giveaways",
      "showcase_posts",
      "passport_claims",
      "community_memories",
      "community_quotes",
      "playlist_tracks",
      "community_recs",
      "server_lore",
      "community_shoutouts",
      "skill_entries",
      "asset_wishlist",
      "admin_inbox_drafts",
      "timeline_events",
    ];
    let removed = 0;
    // Also remove messages of demo tickets
    const demoTickets = this.db
      .prepare("SELECT id FROM tickets WHERE guild_id = ? AND is_demo = 1")
      .all(guildId) as Array<{ id: string }>;
    for (const t of demoTickets) {
      this.db.prepare("DELETE FROM ticket_messages WHERE ticket_id = ?").run(t.id);
    }
    for (const tbl of tables) {
      const res = this.db.prepare(`DELETE FROM ${tbl} WHERE guild_id = ? AND is_demo = 1`).run(guildId);
      removed += Number(res.changes);
    }
    return removed;
  }
}
