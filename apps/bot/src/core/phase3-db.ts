import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export const PHASE3_MIGRATION_SQL = `
  CREATE TABLE IF NOT EXISTS tempvoice_channels (
    channel_id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    hub_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    waiting_room_id TEXT,
    locked INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    trusted_json TEXT NOT NULL DEFAULT '[]',
    blocked_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tv_guild ON tempvoice_channels (guild_id, owner_id);

  CREATE TABLE IF NOT EXISTS leveling_users (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    chat_xp INTEGER NOT NULL DEFAULT 0,
    chat_level INTEGER NOT NULL DEFAULT 0,
    voice_xp INTEGER NOT NULL DEFAULT 0,
    voice_level INTEGER NOT NULL DEFAULT 0,
    voice_minutes INTEGER NOT NULL DEFAULT 0,
    overall_level INTEGER NOT NULL DEFAULT 0,
    level_points INTEGER NOT NULL DEFAULT 0,
    total_points_earned INTEGER NOT NULL DEFAULT 0,
    daily_streak INTEGER NOT NULL DEFAULT 0,
    longest_streak INTEGER NOT NULL DEFAULT 0,
    last_active_date TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_lvl_guild_overall ON leveling_users (guild_id, overall_level DESC, chat_xp DESC);

  CREATE TABLE IF NOT EXISTS voice_pair_streaks (
    guild_id TEXT NOT NULL,
    user_a TEXT NOT NULL,
    user_b TEXT NOT NULL,
    user_a_name TEXT NOT NULL DEFAULT '',
    user_b_name TEXT NOT NULL DEFAULT '',
    streak_days INTEGER NOT NULL DEFAULT 1,
    longest_streak INTEGER NOT NULL DEFAULT 1,
    total_minutes INTEGER NOT NULL DEFAULT 0,
    last_session_date TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_a, user_b)
  );
  CREATE INDEX IF NOT EXISTS idx_vp_guild ON voice_pair_streaks (guild_id, streak_days DESC);

  CREATE TABLE IF NOT EXISTS roleshop_custom_roles (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    role_id TEXT,
    role_name TEXT NOT NULL DEFAULT 'Custom Role',
    color_primary TEXT NOT NULL DEFAULT '#7C83FD',
    color_secondary TEXT,
    icon_url TEXT,
    expires_at TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_rshop_exp ON roleshop_custom_roles (active, expires_at);

  CREATE TABLE IF NOT EXISTS music_user_prefs (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    personal_prefix TEXT,
    profile_trigger TEXT,
    radio_name TEXT,
    default_volume INTEGER,
    accent_color TEXT,
    banner_url TEXT,
    songs_played INTEGER NOT NULL DEFAULT 0,
    listen_seconds INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_mup_trigger ON music_user_prefs (guild_id, profile_trigger);

  CREATE TABLE IF NOT EXISTS music_favorites (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '',
    duration_sec INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_mfav_user ON music_favorites (guild_id, user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS music_playlists (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    tracks_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_mpl_user ON music_playlists (guild_id, user_id);

  CREATE TABLE IF NOT EXISTS music_history (
    id TEXT PRIMARY KEY,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    played_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_mhist_guild ON music_history (guild_id, played_at DESC);
`;

export function xpForLevel(level: number): number {
  return Math.max(100, Math.floor(100 * Math.pow(Math.max(0, level), 1.5) + 100));
}

export function computeLevelFromXp(xp: number): { level: number; currentXp: number; neededXp: number } {
  let lvl = 0;
  let rem = Math.max(0, Math.floor(xp));
  while (lvl < 500) {
    const need = xpForLevel(lvl);
    if (rem < need) return { level: lvl, currentXp: rem, neededXp: need };
    rem -= need;
    lvl++;
  }
  return { level: 500, currentXp: rem, neededXp: xpForLevel(500) };
}

export function computeOverallLevel(chatLevel: number, voiceLevel: number): number {
  return Math.floor((chatLevel + voiceLevel) / 2) + Math.floor(Math.min(chatLevel, voiceLevel) * 0.25);
}

export class Phase3Store {
  public readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  // =========================================================================
  // WAVE 3A: TEMPVOICE
  // =========================================================================
  private mapTempVoice(r: Record<string, unknown>) {
    return {
      channelId: String(r.channel_id),
      guildId: String(r.guild_id),
      hubId: String(r.hub_id),
      ownerId: String(r.owner_id),
      waitingRoomId: r.waiting_room_id ? String(r.waiting_room_id) : null,
      locked: Boolean(r.locked),
      hidden: Boolean(r.hidden),
      trusted: JSON.parse(String(r.trusted_json || "[]")) as string[],
      blocked: JSON.parse(String(r.blocked_json || "[]")) as string[],
      createdAt: String(r.created_at),
    };
  }

  upsertTempVoice(input: {
    channelId: string;
    guildId: string;
    hubId: string;
    ownerId: string;
    waitingRoomId?: string | null;
    locked?: boolean;
    hidden?: boolean;
    trusted?: string[];
    blocked?: string[];
  }) {
    const cur = this.getTempVoice(input.channelId);
    const now = cur?.createdAt ?? new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO tempvoice_channels (channel_id, guild_id, hub_id, owner_id, waiting_room_id, locked, hidden, trusted_json, blocked_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(channel_id) DO UPDATE SET
           owner_id = excluded.owner_id,
           waiting_room_id = excluded.waiting_room_id,
           locked = excluded.locked,
           hidden = excluded.hidden,
           trusted_json = excluded.trusted_json,
           blocked_json = excluded.blocked_json`
      )
      .run(
        input.channelId,
        input.guildId,
        input.hubId,
        input.ownerId,
        input.waitingRoomId !== undefined ? input.waitingRoomId : (cur?.waitingRoomId ?? null),
        (input.locked ?? cur?.locked ?? false) ? 1 : 0,
        (input.hidden ?? cur?.hidden ?? false) ? 1 : 0,
        JSON.stringify(input.trusted ?? cur?.trusted ?? []),
        JSON.stringify(input.blocked ?? cur?.blocked ?? []),
        now
      );
    return this.getTempVoice(input.channelId)!;
  }

  getTempVoice(channelId: string) {
    const r = this.db.prepare("SELECT * FROM tempvoice_channels WHERE channel_id = ?").get(channelId) as
      | Record<string, unknown>
      | undefined;
    return r ? this.mapTempVoice(r) : null;
  }

  getTempVoiceByWaitingRoom(waitingRoomId: string) {
    const r = this.db.prepare("SELECT * FROM tempvoice_channels WHERE waiting_room_id = ?").get(waitingRoomId) as
      | Record<string, unknown>
      | undefined;
    return r ? this.mapTempVoice(r) : null;
  }

  listTempVoices(guildId: string) {
    const rows = this.db
      .prepare("SELECT * FROM tempvoice_channels WHERE guild_id = ? ORDER BY created_at DESC")
      .all(guildId) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapTempVoice(r));
  }

  deleteTempVoice(channelId: string): boolean {
    const res = this.db.prepare("DELETE FROM tempvoice_channels WHERE channel_id = ?").run(channelId);
    return Number(res.changes) > 0;
  }

  // =========================================================================
  // WAVE 3B: 3-TRACK LEVELING, STREAKS & LEVEL POINTS ROLE SHOP
  // =========================================================================
  private mapLevelUser(r: Record<string, unknown>) {
    const chatXp = Number(r.chat_xp || 0);
    const voiceXp = Number(r.voice_xp || 0);
    const chatCalc = computeLevelFromXp(chatXp);
    const voiceCalc = computeLevelFromXp(voiceXp);
    return {
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username || ""),
      avatarUrl: String(r.avatar_url || ""),
      chatXp,
      chatLevel: Number(r.chat_level || chatCalc.level),
      chatProgress: chatCalc,
      voiceXp,
      voiceLevel: Number(r.voice_level || voiceCalc.level),
      voiceProgress: voiceCalc,
      voiceMinutes: Number(r.voice_minutes || 0),
      overallLevel: Number(r.overall_level || 0),
      levelPoints: Number(r.level_points || 0),
      totalPointsEarned: Number(r.total_points_earned || 0),
      dailyStreak: Number(r.daily_streak || 0),
      longestStreak: Number(r.longest_streak || 0),
      lastActiveDate: r.last_active_date ? String(r.last_active_date) : null,
      updatedAt: String(r.updated_at),
    };
  }

  getLevelUser(guildId: string, userId: string) {
    const r = this.db
      .prepare("SELECT * FROM leveling_users WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    if (!r) {
      const now = new Date().toISOString();
      return {
        guildId,
        userId,
        username: "",
        avatarUrl: "",
        chatXp: 0,
        chatLevel: 0,
        chatProgress: computeLevelFromXp(0),
        voiceXp: 0,
        voiceLevel: 0,
        voiceProgress: computeLevelFromXp(0),
        voiceMinutes: 0,
        overallLevel: 0,
        levelPoints: 0,
        totalPointsEarned: 0,
        dailyStreak: 0,
        longestStreak: 0,
        lastActiveDate: null as string | null,
        updatedAt: now,
      };
    }
    return this.mapLevelUser(r);
  }

  addXp(input: {
    guildId: string;
    userId: string;
    username: string;
    avatarUrl?: string;
    track: "chat" | "voice";
    amount: number;
    voiceMinutesDelta?: number;
    pointsPerLevelUp?: number;
    milestoneInterval?: number;
    milestoneBonusPoints?: number;
  }) {
    const cur = this.getLevelUser(input.guildId, input.userId);
    const oldChatLvl = cur.chatLevel;
    const oldVoiceLvl = cur.voiceLevel;
    const oldOverall = cur.overallLevel;

    const nextChatXp = input.track === "chat" ? cur.chatXp + Math.max(0, input.amount) : cur.chatXp;
    const nextVoiceXp = input.track === "voice" ? cur.voiceXp + Math.max(0, input.amount) : cur.voiceXp;
    const nextVoiceMin = cur.voiceMinutes + Math.max(0, input.voiceMinutesDelta ?? 0);

    const newChatLvl = computeLevelFromXp(nextChatXp).level;
    const newVoiceLvl = computeLevelFromXp(nextVoiceXp).level;
    const newOverall = computeOverallLevel(newChatLvl, newVoiceLvl);

    const trackGain =
      input.track === "chat" ? Math.max(0, newChatLvl - oldChatLvl) : Math.max(0, newVoiceLvl - oldVoiceLvl);
    const ptsPerLvl = input.pointsPerLevelUp ?? 1;
    const msInt = input.milestoneInterval ?? 10;
    const msBonus = input.milestoneBonusPoints ?? 2;

    let pointsGained = trackGain * ptsPerLvl;
    if (trackGain > 0 && msInt > 0) {
      const start = input.track === "chat" ? oldChatLvl : oldVoiceLvl;
      const end = input.track === "chat" ? newChatLvl : newVoiceLvl;
      for (let l = start + 1; l <= end; l++) {
        if (l % msInt === 0) pointsGained += msBonus;
      }
    }

    // Update Daily Activity Streak
    const today = new Date().toISOString().slice(0, 10);
    let dailyStreak = cur.dailyStreak;
    let longestStreak = cur.longestStreak;
    if (cur.lastActiveDate !== today) {
      const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
      dailyStreak = cur.lastActiveDate === yesterday ? cur.dailyStreak + 1 : 1;
      longestStreak = Math.max(longestStreak, dailyStreak);
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO leveling_users (
          guild_id, user_id, username, avatar_url, chat_xp, chat_level, voice_xp, voice_level,
          voice_minutes, overall_level, level_points, total_points_earned, daily_streak, longest_streak, last_active_date, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(guild_id, user_id) DO UPDATE SET
          username = excluded.username,
          avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE leveling_users.avatar_url END,
          chat_xp = excluded.chat_xp,
          chat_level = excluded.chat_level,
          voice_xp = excluded.voice_xp,
          voice_level = excluded.voice_level,
          voice_minutes = excluded.voice_minutes,
          overall_level = excluded.overall_level,
          level_points = excluded.level_points,
          total_points_earned = excluded.total_points_earned,
          daily_streak = excluded.daily_streak,
          longest_streak = excluded.longest_streak,
          last_active_date = excluded.last_active_date,
          updated_at = excluded.updated_at`
      )
      .run(
        input.guildId,
        input.userId,
        input.username,
        input.avatarUrl || "",
        nextChatXp,
        newChatLvl,
        nextVoiceXp,
        newVoiceLvl,
        nextVoiceMin,
        newOverall,
        cur.levelPoints + pointsGained,
        cur.totalPointsEarned + pointsGained,
        dailyStreak,
        longestStreak,
        today,
        now
      );

    return {
      user: this.getLevelUser(input.guildId, input.userId),
      leveledUp: trackGain > 0 || newOverall > oldOverall,
      oldTrackLevel: input.track === "chat" ? oldChatLvl : oldVoiceLvl,
      newTrackLevel: input.track === "chat" ? newChatLvl : newVoiceLvl,
      oldOverall,
      newOverall,
      pointsGained,
    };
  }

  adjustLevelPoints(guildId: string, userId: string, delta: number, username = ""): { ok: boolean; balance: number } {
    const cur = this.getLevelUser(guildId, userId);
    const next = cur.levelPoints + delta;
    if (next < 0) return { ok: false, balance: cur.levelPoints };
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO leveling_users (guild_id, user_id, username, level_points, total_points_earned, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET
           level_points = excluded.level_points,
           total_points_earned = leveling_users.total_points_earned + ?,
           updated_at = excluded.updated_at`
      )
      .run(guildId, userId, username || cur.username || userId, next, Math.max(0, delta), now, Math.max(0, delta));
    return { ok: true, balance: next };
  }

  transferLevelPoints(
    guildId: string,
    fromUserId: string,
    fromName: string,
    toUserId: string,
    toName: string,
    amount: number
  ): { ok: boolean; error?: string; senderBalance?: number; receiverBalance?: number } {
    const clean = Math.floor(amount);
    if (clean <= 0) return { ok: false, error: "Jumlah poin harus lebih dari 0." };
    if (fromUserId === toUserId) return { ok: false, error: "Tidak bisa transfer ke diri sendiri." };
    const debit = this.adjustLevelPoints(guildId, fromUserId, -clean, fromName);
    if (!debit.ok) return { ok: false, error: `Poin tidak cukup (saldo kamu: ${debit.balance} poin).` };
    const credit = this.adjustLevelPoints(guildId, toUserId, clean, toName);
    return { ok: true, senderBalance: debit.balance, receiverBalance: credit.balance };
  }

  listLeaderboard(guildId: string, track: "overall" | "chat" | "voice" | "streak" = "overall", limit = 25) {
    const orderBy =
      track === "chat"
        ? "chat_xp DESC"
        : track === "voice"
          ? "voice_xp DESC"
          : track === "streak"
            ? "daily_streak DESC, overall_level DESC"
            : "overall_level DESC, (chat_xp + voice_xp) DESC";
    const rows = this.db
      .prepare(`SELECT * FROM leveling_users WHERE guild_id = ? ORDER BY ${orderBy} LIMIT ?`)
      .all(guildId, limit) as Array<Record<string, unknown>>;
    return rows.map((r, idx) => ({ rank: idx + 1, ...this.mapLevelUser(r) }));
  }

  // ---- Voice Pair Streaks ----
  recordVoicePairSession(guildId: string, u1: { id: string; name: string }, u2: { id: string; name: string }, minutesDelta = 1) {
    if (u1.id === u2.id) return null;
    const [a, b] = u1.id < u2.id ? [u1, u2] : [u2, u1];
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400_000).toISOString().slice(0, 10);
    const cur = this.db
      .prepare("SELECT * FROM voice_pair_streaks WHERE guild_id = ? AND user_a = ? AND user_b = ?")
      .get(guildId, a.id, b.id) as Record<string, unknown> | undefined;

    let streak = 1;
    let longest = 1;
    let totalMinutes = minutesDelta;
    if (cur) {
      totalMinutes = Number(cur.total_minutes || 0) + minutesDelta;
      const lastDate = String(cur.last_session_date || "");
      streak = lastDate === today ? Number(cur.streak_days || 1) : lastDate === yesterday ? Number(cur.streak_days || 0) + 1 : 1;
      longest = Math.max(Number(cur.longest_streak || 1), streak);
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO voice_pair_streaks (guild_id, user_a, user_b, user_a_name, user_b_name, streak_days, longest_streak, total_minutes, last_session_date, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_a, user_b) DO UPDATE SET
           user_a_name = excluded.user_a_name,
           user_b_name = excluded.user_b_name,
           streak_days = excluded.streak_days,
           longest_streak = excluded.longest_streak,
           total_minutes = excluded.total_minutes,
           last_session_date = excluded.last_session_date,
           updated_at = excluded.updated_at`
      )
      .run(guildId, a.id, b.id, a.name, b.name, streak, longest, totalMinutes, today, now);

    return { guildId, userA: a.id, userB: b.id, userAName: a.name, userBName: b.name, streakDays: streak, longestStreak: longest, totalMinutes };
  }

  listVoicePairStreaks(guildId: string, userId?: string, limit = 15) {
    const rows = (
      userId
        ? this.db
            .prepare("SELECT * FROM voice_pair_streaks WHERE guild_id = ? AND (user_a = ? OR user_b = ?) ORDER BY streak_days DESC, total_minutes DESC LIMIT ?")
            .all(guildId, userId, userId, limit)
        : this.db
            .prepare("SELECT * FROM voice_pair_streaks WHERE guild_id = ? ORDER BY streak_days DESC, total_minutes DESC LIMIT ?")
            .all(guildId, limit)
    ) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      guildId: String(r.guild_id),
      userA: String(r.user_a),
      userB: String(r.user_b),
      userAName: String(r.user_a_name),
      userBName: String(r.user_b_name),
      streakDays: Number(r.streak_days || 1),
      longestStreak: Number(r.longest_streak || 1),
      totalMinutes: Number(r.total_minutes || 0),
      lastSessionDate: String(r.last_session_date),
    }));
  }

  // ---- Role Shop Custom Roles (Level Points) ----
  private mapRoleShopRole(r: Record<string, unknown>) {
    return {
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username || ""),
      roleId: r.role_id ? String(r.role_id) : null,
      roleName: String(r.role_name || "Custom Role"),
      colorPrimary: String(r.color_primary || "#7C83FD"),
      colorSecondary: r.color_secondary ? String(r.color_secondary) : null,
      iconUrl: r.icon_url ? String(r.icon_url) : null,
      expiresAt: String(r.expires_at),
      active: Boolean(r.active),
      updatedAt: String(r.updated_at),
    };
  }

  getRoleShopCustomRole(guildId: string, userId: string) {
    const r = this.db
      .prepare("SELECT * FROM roleshop_custom_roles WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    return r ? this.mapRoleShopRole(r) : null;
  }

  upsertRoleShopCustomRole(input: {
    guildId: string;
    userId: string;
    username?: string;
    roleId?: string | null;
    roleName?: string;
    colorPrimary?: string;
    colorSecondary?: string | null;
    iconUrl?: string | null;
    expiresAt: string;
    active?: boolean;
  }) {
    const cur = this.getRoleShopCustomRole(input.guildId, input.userId);
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO roleshop_custom_roles (guild_id, user_id, username, role_id, role_name, color_primary, color_secondary, icon_url, expires_at, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET
           username = excluded.username,
           role_id = excluded.role_id,
           role_name = excluded.role_name,
           color_primary = excluded.color_primary,
           color_secondary = excluded.color_secondary,
           icon_url = excluded.icon_url,
           expires_at = excluded.expires_at,
           active = excluded.active,
           updated_at = excluded.updated_at`
      )
      .run(
        input.guildId,
        input.userId,
        input.username ?? cur?.username ?? "",
        input.roleId !== undefined ? input.roleId : (cur?.roleId ?? null),
        input.roleName ?? cur?.roleName ?? "Custom Role",
        input.colorPrimary ?? cur?.colorPrimary ?? "#7C83FD",
        input.colorSecondary !== undefined ? input.colorSecondary : (cur?.colorSecondary ?? null),
        input.iconUrl !== undefined ? input.iconUrl : (cur?.iconUrl ?? null),
        input.expiresAt,
        (input.active ?? true) ? 1 : 0,
        now
      );
    return this.getRoleShopCustomRole(input.guildId, input.userId)!;
  }

  listExpiredRoleShopRoles(nowIso: string) {
    const rows = this.db
      .prepare("SELECT * FROM roleshop_custom_roles WHERE active = 1 AND expires_at <= ?")
      .all(nowIso) as Array<Record<string, unknown>>;
    return rows.map((r) => this.mapRoleShopRole(r));
  }

  deactivateRoleShopRole(guildId: string, userId: string): void {
    this.db
      .prepare("UPDATE roleshop_custom_roles SET active = 0, updated_at = ? WHERE guild_id = ? AND user_id = ?")
      .run(new Date().toISOString(), guildId, userId);
  }

  // =========================================================================
  // WAVE 3C: FREE MUSIC USER PREFS, PERSONAL PREFIX, TRIGGER, FAVORITES, PLAYLISTS & HISTORY
  // =========================================================================
  getMusicUserPrefs(guildId: string, userId: string) {
    const r = this.db
      .prepare("SELECT * FROM music_user_prefs WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    if (!r) {
      return {
        guildId,
        userId,
        personalPrefix: null as string | null,
        profileTrigger: null as string | null,
        radioName: null as string | null,
        defaultVolume: null as number | null,
        accentColor: null as string | null,
        bannerUrl: null as string | null,
        songsPlayed: 0,
        listenSeconds: 0,
      };
    }
    return {
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      personalPrefix: r.personal_prefix ? String(r.personal_prefix) : null,
      profileTrigger: r.profile_trigger ? String(r.profile_trigger) : null,
      radioName: r.radio_name ? String(r.radio_name) : null,
      defaultVolume: r.default_volume !== null && r.default_volume !== undefined ? Number(r.default_volume) : null,
      accentColor: r.accent_color ? String(r.accent_color) : null,
      bannerUrl: r.banner_url ? String(r.banner_url) : null,
      songsPlayed: Number(r.songs_played || 0),
      listenSeconds: Number(r.listen_seconds || 0),
    };
  }

  upsertMusicUserPrefs(
    guildId: string,
    userId: string,
    patch: {
      personalPrefix?: string | null;
      profileTrigger?: string | null;
      radioName?: string | null;
      defaultVolume?: number | null;
      accentColor?: string | null;
      bannerUrl?: string | null;
    }
  ) {
    const cur = this.getMusicUserPrefs(guildId, userId);
    const merged = {
      personalPrefix: patch.personalPrefix !== undefined ? patch.personalPrefix : cur.personalPrefix,
      profileTrigger: patch.profileTrigger !== undefined ? patch.profileTrigger : cur.profileTrigger,
      radioName: patch.radioName !== undefined ? patch.radioName : cur.radioName,
      defaultVolume: patch.defaultVolume !== undefined ? patch.defaultVolume : cur.defaultVolume,
      accentColor: patch.accentColor !== undefined ? patch.accentColor : cur.accentColor,
      bannerUrl: patch.bannerUrl !== undefined ? patch.bannerUrl : cur.bannerUrl,
    };
    this.db
      .prepare(
        `INSERT INTO music_user_prefs (guild_id, user_id, personal_prefix, profile_trigger, radio_name, default_volume, accent_color, banner_url, songs_played, listen_seconds, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET
           personal_prefix = excluded.personal_prefix,
           profile_trigger = excluded.profile_trigger,
           radio_name = excluded.radio_name,
           default_volume = excluded.default_volume,
           accent_color = excluded.accent_color,
           banner_url = excluded.banner_url,
           updated_at = excluded.updated_at`
      )
      .run(
        guildId,
        userId,
        merged.personalPrefix,
        merged.profileTrigger,
        merged.radioName,
        merged.defaultVolume,
        merged.accentColor,
        merged.bannerUrl,
        cur.songsPlayed,
        cur.listenSeconds,
        new Date().toISOString()
      );
    return this.getMusicUserPrefs(guildId, userId);
  }

  findUserByProfileTrigger(guildId: string, triggerWord: string): string | null {
    const r = this.db
      .prepare("SELECT user_id FROM music_user_prefs WHERE guild_id = ? AND LOWER(profile_trigger) = ? LIMIT 1")
      .get(guildId, triggerWord.toLowerCase()) as { user_id: string } | undefined;
    return r ? String(r.user_id) : null;
  }

  recordTrackPlay(guildId: string, userId: string, username: string, title: string, url: string, durationSec: number): void {
    const now = new Date().toISOString();
    const id = `mh-${crypto.randomUUID().slice(0, 8)}`;
    this.db
      .prepare("INSERT INTO music_history (id, guild_id, user_id, username, title, url, duration_sec, played_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, guildId, userId, username, title.slice(0, 140), url, Math.max(0, Math.floor(durationSec)), now);

    const cur = this.getMusicUserPrefs(guildId, userId);
    this.db
      .prepare(
        `INSERT INTO music_user_prefs (guild_id, user_id, songs_played, listen_seconds, updated_at)
         VALUES (?, ?, 1, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET
           songs_played = music_user_prefs.songs_played + 1,
           listen_seconds = music_user_prefs.listen_seconds + excluded.listen_seconds,
           updated_at = excluded.updated_at`
      )
      .run(guildId, userId, Math.max(0, Math.floor(durationSec)), now);
    void cur;
  }

  listMusicHistory(guildId: string, limit = 20) {
    const rows = this.db
      .prepare("SELECT * FROM music_history WHERE guild_id = ? ORDER BY played_at DESC LIMIT ?")
      .all(guildId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      username: String(r.username),
      title: String(r.title),
      url: String(r.url),
      durationSec: Number(r.duration_sec || 0),
      playedAt: String(r.played_at),
    }));
  }

  addMusicFavorite(guildId: string, userId: string, title: string, url: string, author = "", durationSec = 0) {
    const id = `mfav-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare("INSERT INTO music_favorites (id, guild_id, user_id, title, url, author, duration_sec, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, guildId, userId, title.slice(0, 140), url, author.slice(0, 80), Math.max(0, Math.floor(durationSec)), now);
    return { id, title, url, author, durationSec, createdAt: now };
  }

  listMusicFavorites(guildId: string, userId: string) {
    const rows = this.db
      .prepare("SELECT * FROM music_favorites WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 50")
      .all(guildId, userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      url: String(r.url),
      author: String(r.author),
      durationSec: Number(r.duration_sec || 0),
      createdAt: String(r.created_at),
    }));
  }

  deleteMusicFavorite(id: string, userId: string): boolean {
    const res = this.db.prepare("DELETE FROM music_favorites WHERE id = ? AND user_id = ?").run(id, userId);
    return Number(res.changes) > 0;
  }

  saveMusicPlaylist(guildId: string, userId: string, name: string, tracks: Array<{ title: string; url: string }>) {
    const cleanName = name.trim().slice(0, 40);
    const existing = this.db
      .prepare("SELECT id FROM music_playlists WHERE guild_id = ? AND user_id = ? AND LOWER(name) = ?")
      .get(guildId, userId, cleanName.toLowerCase()) as { id: string } | undefined;
    const id = existing?.id ?? `mpl-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO music_playlists (id, guild_id, user_id, name, tracks_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET tracks_json = excluded.tracks_json, updated_at = excluded.updated_at`
      )
      .run(id, guildId, userId, cleanName, JSON.stringify(tracks.slice(0, 100)), now);
    return { id, name: cleanName, tracks, updatedAt: now };
  }

  listMusicPlaylists(guildId: string, userId: string) {
    const rows = this.db
      .prepare("SELECT * FROM music_playlists WHERE guild_id = ? AND user_id = ? ORDER BY updated_at DESC LIMIT 20")
      .all(guildId, userId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      tracks: JSON.parse(String(r.tracks_json || "[]")) as Array<{ title: string; url: string }>,
      updatedAt: String(r.updated_at),
    }));
  }
}
