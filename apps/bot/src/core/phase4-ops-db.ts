import type { DatabaseSync } from "node:sqlite";

export const PHASE4_OPS_MIGRATION_SQL = `
-- Wave 4B: Staff Attendance, Duty, KPI & Internal Ops
CREATE TABLE IF NOT EXISTS staff_profiles (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  division TEXT NOT NULL DEFAULT 'Staff',
  is_on_duty INTEGER NOT NULL DEFAULT 0,
  duty_started_at TEXT,
  duty_total_minutes INTEGER NOT NULL DEFAULT 0,
  is_trial INTEGER NOT NULL DEFAULT 0,
  trial_ends_at TEXT,
  last_active_at TEXT,
  kudos_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS staff_daily_metrics (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  date_wib TEXT NOT NULL,
  present INTEGER NOT NULL DEFAULT 0,
  online_minutes INTEGER NOT NULL DEFAULT 0,
  idle_minutes INTEGER NOT NULL DEFAULT 0,
  dnd_minutes INTEGER NOT NULL DEFAULT 0,
  valid_chats INTEGER NOT NULL DEFAULT 0,
  voice_minutes INTEGER NOT NULL DEFAULT 0,
  tickets_handled INTEGER NOT NULL DEFAULT 0,
  mod_cases INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id, date_wib)
);
CREATE INDEX IF NOT EXISTS idx_staff_daily_guild_date ON staff_daily_metrics (guild_id, date_wib DESC);

CREATE TABLE IF NOT EXISTS staff_chat_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  message_url TEXT NOT NULL,
  content TEXT NOT NULL,
  word_count INTEGER NOT NULL,
  date_wib TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_staff_chat_logs_guild ON staff_chat_logs (guild_id, date_wib DESC, id DESC);

CREATE TABLE IF NOT EXISTS staff_hourly_heatmap (
  guild_id TEXT NOT NULL,
  hour_wib INTEGER NOT NULL,
  member_msgs INTEGER NOT NULL DEFAULT 0,
  staff_online_ticks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, hour_wib)
);

CREATE TABLE IF NOT EXISTS staff_loa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  reason TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_staff_loa_guild ON staff_loa (guild_id, status);

CREATE TABLE IF NOT EXISTS staff_memos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  channel_id TEXT,
  message_id TEXT,
  read_by_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  assignee_id TEXT NOT NULL,
  assignee_name TEXT NOT NULL,
  creator_name TEXT NOT NULL,
  title TEXT NOT NULL,
  due_at TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_kudos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  from_user_id TEXT NOT NULL,
  to_user_id TEXT NOT NULL,
  to_username TEXT NOT NULL,
  reason TEXT NOT NULL,
  month_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_anon_feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL
);

-- Wave 4C: Open Recruitment (Oprec)
CREATE TABLE IF NOT EXISTS oprec_applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  applicant_id TEXT NOT NULL,
  applicant_name TEXT NOT NULL,
  avatar_url TEXT,
  division_id TEXT NOT NULL,
  division_name TEXT NOT NULL,
  answers_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  votes_up_json TEXT NOT NULL DEFAULT '[]',
  votes_down_json TEXT NOT NULL DEFAULT '[]',
  notes_json TEXT NOT NULL DEFAULT '[]',
  interview_channel_id TEXT,
  review_message_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oprec_guild ON oprec_applications (guild_id, status, created_at DESC);

-- Wave 4D: Humas, Partnership CRM & Anon Aspirations
CREATE TABLE IF NOT EXISTS partners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  server_name TEXT NOT NULL,
  pic_user_id TEXT NOT NULL,
  pic_username TEXT NOT NULL,
  backup_pic_id TEXT,
  backup_pic_name TEXT,
  invite_link TEXT,
  invite_status TEXT NOT NULL DEFAULT 'unknown',
  tags_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending',
  strikes INTEGER NOT NULL DEFAULT 0,
  ad_text TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  last_checked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_partners_guild ON partners (guild_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS anon_aspirations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  sender_hash TEXT NOT NULL,
  sender_user_id TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Aspirasi',
  status TEXT NOT NULL DEFAULT 'open',
  messages_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_anon_asp_guild ON anon_aspirations (guild_id, status, updated_at DESC);

-- Wave 4E: Invite Tracker & Campaign Growth
CREATE TABLE IF NOT EXISTS invite_members (
  guild_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  inviter_id TEXT,
  invite_code TEXT,
  is_fake INTEGER NOT NULL DEFAULT 0,
  left_at TEXT,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (guild_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_invite_members_inviter ON invite_members (guild_id, inviter_id);
CREATE INDEX IF NOT EXISTS idx_invite_members_code ON invite_members (guild_id, invite_code);

CREATE TABLE IF NOT EXISTS invite_bonus (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  bonus_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);
`;

export function getWibDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function getWibHour(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    hour: "numeric",
    hour12: false,
  }).formatToParts(date);
  return Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  try {
    return JSON.parse(String(raw)) as T;
  } catch {
    return fallback;
  }
}

export interface StaffProfileRecord {
  guildId: string;
  userId: string;
  username: string;
  division: string;
  isOnDuty: boolean;
  dutyStartedAt: string | null;
  dutyTotalMinutes: number;
  isTrial: boolean;
  trialEndsAt: string | null;
  lastActiveAt: string | null;
  kudosCount: number;
}

export interface StaffDailyRecord {
  guildId: string;
  userId: string;
  dateWib: string;
  present: boolean;
  onlineMinutes: number;
  idleMinutes: number;
  dndMinutes: number;
  validChats: number;
  voiceMinutes: number;
  ticketsHandled: number;
  modCases: number;
}

export interface StaffLoaRecord {
  id: number;
  guildId: string;
  userId: string;
  username: string;
  reason: string;
  startDate: string;
  endDate: string;
  status: "active" | "completed" | "cancelled";
  createdAt: string;
}

export interface StaffMemoRecord {
  id: number;
  guildId: string;
  title: string;
  content: string;
  authorId: string;
  authorName: string;
  channelId: string | null;
  messageId: string | null;
  readBy: string[];
  createdAt: string;
}

export interface StaffTaskRecord {
  id: number;
  guildId: string;
  assigneeId: string;
  assigneeName: string;
  creatorName: string;
  title: string;
  dueAt: string | null;
  status: "open" | "done";
  createdAt: string;
}

export interface OprecApplicationRecord {
  id: number;
  guildId: string;
  applicantId: string;
  applicantName: string;
  avatarUrl: string | null;
  divisionId: string;
  divisionName: string;
  answers: Array<{ question: string; answer: string }>;
  status: "pending" | "interview" | "accepted" | "rejected" | "waitlist";
  votesUp: string[];
  votesDown: string[];
  notes: Array<{ author: string; text: string; at: string }>;
  interviewChannelId: string | null;
  reviewMessageId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerRecord {
  id: number;
  guildId: string;
  serverName: string;
  picUserId: string;
  picUsername: string;
  backupPicId: string | null;
  backupPicName: string | null;
  inviteLink: string | null;
  inviteStatus: "valid" | "invalid" | "unknown";
  tags: string[];
  status: "pending" | "active" | "paused" | "blacklist";
  strikes: number;
  adText: string;
  notes: string;
  lastCheckedAt: string | null;
  createdAt: string;
}

export interface AnonAspirationRecord {
  id: number;
  guildId: string;
  senderHash: string;
  senderUserId: string; // Never expose to Web UI!
  category: string;
  status: "open" | "closed";
  messages: Array<{ from: "member" | "humas"; authorLabel: string; text: string; at: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface InviteStatsRecord {
  userId: string;
  regular: number;
  left: number;
  fake: number;
  bonus: number;
  total: number;
}

export class Phase4OpsStore {
  constructor(private readonly db: DatabaseSync) {}

  // ================= WAVE 4B: STAFF ATTENDANCE & OPS =================

  upsertStaffProfile(input: {
    guildId: string;
    userId: string;
    username: string;
    division?: string;
    isTrial?: boolean;
    trialEndsAt?: string | null;
    lastActiveAt?: string | null;
  }): StaffProfileRecord {
    const existing = this.getStaffProfile(input.guildId, input.userId);
    if (!existing) {
      this.db
        .prepare(
          `INSERT INTO staff_profiles (guild_id, user_id, username, division, is_trial, trial_ends_at, last_active_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.guildId,
          input.userId,
          input.username,
          input.division ?? "Staff",
          input.isTrial ? 1 : 0,
          input.trialEndsAt ?? null,
          input.lastActiveAt ?? new Date().toISOString()
        );
    } else {
      this.db
        .prepare(
          `UPDATE staff_profiles
           SET username = ?, division = ?, is_trial = ?, trial_ends_at = ?, last_active_at = ?
           WHERE guild_id = ? AND user_id = ?`
        )
        .run(
          input.username || existing.username,
          input.division ?? existing.division,
          input.isTrial !== undefined ? (input.isTrial ? 1 : 0) : existing.isTrial ? 1 : 0,
          input.trialEndsAt !== undefined ? input.trialEndsAt : existing.trialEndsAt,
          input.lastActiveAt !== undefined ? input.lastActiveAt : existing.lastActiveAt,
          input.guildId,
          input.userId
        );
    }
    return this.getStaffProfile(input.guildId, input.userId)!;
  }

  getStaffProfile(guildId: string, userId: string): StaffProfileRecord | null {
    const r = this.db
      .prepare("SELECT * FROM staff_profiles WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username),
      division: String(r.division),
      isOnDuty: Boolean(r.is_on_duty),
      dutyStartedAt: r.duty_started_at ? String(r.duty_started_at) : null,
      dutyTotalMinutes: Number(r.duty_total_minutes ?? 0),
      isTrial: Boolean(r.is_trial),
      trialEndsAt: r.trial_ends_at ? String(r.trial_ends_at) : null,
      lastActiveAt: r.last_active_at ? String(r.last_active_at) : null,
      kudosCount: Number(r.kudos_count ?? 0),
    };
  }

  listStaffProfiles(guildId: string): StaffProfileRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM staff_profiles WHERE guild_id = ? ORDER BY is_on_duty DESC, username ASC")
      .all(guildId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username),
      division: String(r.division),
      isOnDuty: Boolean(r.is_on_duty),
      dutyStartedAt: r.duty_started_at ? String(r.duty_started_at) : null,
      dutyTotalMinutes: Number(r.duty_total_minutes ?? 0),
      isTrial: Boolean(r.is_trial),
      trialEndsAt: r.trial_ends_at ? String(r.trial_ends_at) : null,
      lastActiveAt: r.last_active_at ? String(r.last_active_at) : null,
      kudosCount: Number(r.kudos_count ?? 0),
    }));
  }

  toggleStaffDuty(guildId: string, userId: string, username: string, onDuty: boolean): {
    profile: StaffProfileRecord;
    sessionMinutes: number;
  } {
    const cur = this.upsertStaffProfile({ guildId, userId, username });
    const nowIso = new Date().toISOString();
    let sessionMinutes = 0;
    if (onDuty) {
      this.db
        .prepare(
          "UPDATE staff_profiles SET is_on_duty = 1, duty_started_at = ?, last_active_at = ? WHERE guild_id = ? AND user_id = ?"
        )
        .run(nowIso, nowIso, guildId, userId);
      this.bumpStaffDaily(guildId, userId, { present: true });
    } else {
      if (cur.dutyStartedAt) {
        sessionMinutes = Math.max(
          1,
          Math.round((Date.now() - Date.parse(cur.dutyStartedAt)) / 60_000)
        );
      }
      this.db
        .prepare(
          `UPDATE staff_profiles
           SET is_on_duty = 0, duty_started_at = NULL, duty_total_minutes = duty_total_minutes + ?, last_active_at = ?
           WHERE guild_id = ? AND user_id = ?`
        )
        .run(sessionMinutes, nowIso, guildId, userId);
    }
    return { profile: this.getStaffProfile(guildId, userId)!, sessionMinutes };
  }

  bumpStaffDaily(
    guildId: string,
    userId: string,
    delta: {
      dateWib?: string;
      present?: boolean;
      onlineMinutes?: number;
      idleMinutes?: number;
      dndMinutes?: number;
      validChats?: number;
      voiceMinutes?: number;
      ticketsHandled?: number;
      modCases?: number;
    }
  ): StaffDailyRecord {
    const dateWib = delta.dateWib ?? getWibDate();
    this.db
      .prepare(
        `INSERT INTO staff_daily_metrics (
          guild_id, user_id, date_wib, present, online_minutes, idle_minutes, dnd_minutes,
          valid_chats, voice_minutes, tickets_handled, mod_cases
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(guild_id, user_id, date_wib) DO UPDATE SET
          present = MAX(present, excluded.present),
          online_minutes = online_minutes + excluded.online_minutes,
          idle_minutes = idle_minutes + excluded.idle_minutes,
          dnd_minutes = dnd_minutes + excluded.dnd_minutes,
          valid_chats = valid_chats + excluded.valid_chats,
          voice_minutes = voice_minutes + excluded.voice_minutes,
          tickets_handled = tickets_handled + excluded.tickets_handled,
          mod_cases = mod_cases + excluded.mod_cases`
      )
      .run(
        guildId,
        userId,
        dateWib,
        delta.present ? 1 : 0,
        delta.onlineMinutes ?? 0,
        delta.idleMinutes ?? 0,
        delta.dndMinutes ?? 0,
        delta.validChats ?? 0,
        delta.voiceMinutes ?? 0,
        delta.ticketsHandled ?? 0,
        delta.modCases ?? 0
      );
    const r = this.db
      .prepare("SELECT * FROM staff_daily_metrics WHERE guild_id = ? AND user_id = ? AND date_wib = ?")
      .get(guildId, userId, dateWib) as Record<string, unknown>;
    return {
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      dateWib: String(r.date_wib),
      present: Boolean(r.present),
      onlineMinutes: Number(r.online_minutes ?? 0),
      idleMinutes: Number(r.idle_minutes ?? 0),
      dndMinutes: Number(r.dnd_minutes ?? 0),
      validChats: Number(r.valid_chats ?? 0),
      voiceMinutes: Number(r.voice_minutes ?? 0),
      ticketsHandled: Number(r.tickets_handled ?? 0),
      modCases: Number(r.mod_cases ?? 0),
    };
  }

  getStaffKpiSummary(guildId: string, userId: string, days = 7): {
    daysPresent: number;
    onlineMinutes: number;
    idleMinutes: number;
    dndMinutes: number;
    validChats: number;
    voiceMinutes: number;
    ticketsHandled: number;
    modCases: number;
    todayChats: number;
    todayPresent: boolean;
  } {
    const today = getWibDate();
    const cutoff = getWibDate(new Date(Date.now() - Math.max(0, days - 1) * 86_400_000));
    const agg = this.db
      .prepare(
        `SELECT
           SUM(present) AS daysPresent,
           COALESCE(SUM(online_minutes), 0) AS onlineMinutes,
           COALESCE(SUM(idle_minutes), 0) AS idleMinutes,
           COALESCE(SUM(dnd_minutes), 0) AS dndMinutes,
           COALESCE(SUM(valid_chats), 0) AS validChats,
           COALESCE(SUM(voice_minutes), 0) AS voiceMinutes,
           COALESCE(SUM(tickets_handled), 0) AS ticketsHandled,
           COALESCE(SUM(mod_cases), 0) AS modCases
         FROM staff_daily_metrics
         WHERE guild_id = ? AND user_id = ? AND date_wib >= ?`
      )
      .get(guildId, userId, cutoff) as Record<string, number | null>;
    const td = this.db
      .prepare("SELECT present, valid_chats FROM staff_daily_metrics WHERE guild_id = ? AND user_id = ? AND date_wib = ?")
      .get(guildId, userId, today) as { present?: number; valid_chats?: number } | undefined;
    return {
      daysPresent: Number(agg?.daysPresent ?? 0),
      onlineMinutes: Number(agg?.onlineMinutes ?? 0),
      idleMinutes: Number(agg?.idleMinutes ?? 0),
      dndMinutes: Number(agg?.dndMinutes ?? 0),
      validChats: Number(agg?.validChats ?? 0),
      voiceMinutes: Number(agg?.voiceMinutes ?? 0),
      ticketsHandled: Number(agg?.ticketsHandled ?? 0),
      modCases: Number(agg?.modCases ?? 0),
      todayChats: Number(td?.valid_chats ?? 0),
      todayPresent: Boolean(td?.present),
    };
  }

  addStaffChatLog(input: {
    guildId: string;
    userId: string;
    username: string;
    channelId: string;
    messageId: string;
    messageUrl: string;
    content: string;
    wordCount: number;
  }): void {
    const now = new Date();
    this.db
      .prepare(
        `INSERT INTO staff_chat_logs (guild_id, user_id, username, channel_id, message_id, message_url, content, word_count, date_wib, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.guildId,
        input.userId,
        input.username,
        input.channelId,
        input.messageId,
        input.messageUrl,
        input.content.slice(0, 400),
        input.wordCount,
        getWibDate(now),
        now.toISOString()
      );
  }

  listStaffChatLogs(guildId: string, userId?: string, limit = 50): Array<{
    id: number;
    userId: string;
    username: string;
    messageUrl: string;
    content: string;
    wordCount: number;
    dateWib: string;
    createdAt: string;
  }> {
    const rows = userId
      ? (this.db
          .prepare("SELECT * FROM staff_chat_logs WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT ?")
          .all(guildId, userId, limit) as Array<Record<string, unknown>>)
      : (this.db
          .prepare("SELECT * FROM staff_chat_logs WHERE guild_id = ? ORDER BY id DESC LIMIT ?")
          .all(guildId, limit) as Array<Record<string, unknown>>);
    return rows.map((r) => ({
      id: Number(r.id),
      userId: String(r.user_id),
      username: String(r.username),
      messageUrl: String(r.message_url),
      content: String(r.content),
      wordCount: Number(r.word_count),
      dateWib: String(r.date_wib),
      createdAt: String(r.created_at),
    }));
  }

  bumpHeatmap(guildId: string, hourWib: number, memberMsgs: number, staffOnlineTicks: number): void {
    this.db
      .prepare(
        `INSERT INTO staff_hourly_heatmap (guild_id, hour_wib, member_msgs, staff_online_ticks)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(guild_id, hour_wib) DO UPDATE SET
           member_msgs = member_msgs + excluded.member_msgs,
           staff_online_ticks = staff_online_ticks + excluded.staff_online_ticks`
      )
      .run(guildId, hourWib, memberMsgs, staffOnlineTicks);
  }

  getHeatmap(guildId: string): Array<{ hourWib: number; memberMsgs: number; staffOnlineTicks: number }> {
    const rows = this.db
      .prepare("SELECT * FROM staff_hourly_heatmap WHERE guild_id = ? ORDER BY hour_wib ASC")
      .all(guildId) as Array<Record<string, unknown>>;
    const byHour = new Map(rows.map((r) => [Number(r.hour_wib), r]));
    return Array.from({ length: 24 }, (_, h) => {
      const r = byHour.get(h);
      return {
        hourWib: h,
        memberMsgs: Number(r?.member_msgs ?? 0),
        staffOnlineTicks: Number(r?.staff_online_ticks ?? 0),
      };
    });
  }

  createLoa(input: {
    guildId: string;
    userId: string;
    username: string;
    reason: string;
    startDate: string;
    endDate: string;
  }): StaffLoaRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO staff_loa (guild_id, user_id, username, reason, start_date, end_date, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`
      )
      .run(input.guildId, input.userId, input.username, input.reason, input.startDate, input.endDate, now);
    const r = this.db.prepare("SELECT * FROM staff_loa WHERE id = ?").get(Number(res.lastInsertRowid)) as Record<string, unknown>;
    return {
      id: Number(r.id),
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username),
      reason: String(r.reason),
      startDate: String(r.start_date),
      endDate: String(r.end_date),
      status: String(r.status) as "active" | "completed" | "cancelled",
      createdAt: String(r.created_at),
    };
  }

  listLoas(guildId: string, activeOnly = false): StaffLoaRecord[] {
    const rows = activeOnly
      ? (this.db
          .prepare("SELECT * FROM staff_loa WHERE guild_id = ? AND status = 'active' ORDER BY end_date ASC")
          .all(guildId) as Array<Record<string, unknown>>)
      : (this.db
          .prepare("SELECT * FROM staff_loa WHERE guild_id = ? ORDER BY id DESC LIMIT 100")
          .all(guildId) as Array<Record<string, unknown>>);
    return rows.map((r) => ({
      id: Number(r.id),
      guildId: String(r.guild_id),
      userId: String(r.user_id),
      username: String(r.username),
      reason: String(r.reason),
      startDate: String(r.start_date),
      endDate: String(r.end_date),
      status: String(r.status) as "active" | "completed" | "cancelled",
      createdAt: String(r.created_at),
    }));
  }

  updateLoaStatus(guildId: string, id: number, status: "active" | "completed" | "cancelled"): void {
    this.db.prepare("UPDATE staff_loa SET status = ? WHERE guild_id = ? AND id = ?").run(status, guildId, id);
  }

  createMemo(input: {
    guildId: string;
    title: string;
    content: string;
    authorId: string;
    authorName: string;
    channelId?: string | null;
    messageId?: string | null;
  }): StaffMemoRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO staff_memos (guild_id, title, content, author_id, author_name, channel_id, message_id, read_by_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?)`
      )
      .run(input.guildId, input.title, input.content, input.authorId, input.authorName, input.channelId ?? null, input.messageId ?? null, now);
    return this.getMemo(input.guildId, Number(res.lastInsertRowid))!;
  }

  getMemo(guildId: string, id: number): StaffMemoRecord | null {
    const r = this.db.prepare("SELECT * FROM staff_memos WHERE guild_id = ? AND id = ?").get(guildId, id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: Number(r.id),
      guildId: String(r.guild_id),
      title: String(r.title),
      content: String(r.content),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      channelId: r.channel_id ? String(r.channel_id) : null,
      messageId: r.message_id ? String(r.message_id) : null,
      readBy: parseJson<string[]>(r.read_by_json, []),
      createdAt: String(r.created_at),
    };
  }

  markMemoRead(guildId: string, id: number, userId: string): StaffMemoRecord | null {
    const memo = this.getMemo(guildId, id);
    if (!memo) return null;
    if (!memo.readBy.includes(userId)) {
      memo.readBy.push(userId);
      this.db
        .prepare("UPDATE staff_memos SET read_by_json = ? WHERE guild_id = ? AND id = ?")
        .run(JSON.stringify(memo.readBy), guildId, id);
    }
    return memo;
  }

  listMemos(guildId: string, limit = 30): StaffMemoRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM staff_memos WHERE guild_id = ? ORDER BY id DESC LIMIT ?")
      .all(guildId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      guildId: String(r.guild_id),
      title: String(r.title),
      content: String(r.content),
      authorId: String(r.author_id),
      authorName: String(r.author_name),
      channelId: r.channel_id ? String(r.channel_id) : null,
      messageId: r.message_id ? String(r.message_id) : null,
      readBy: parseJson<string[]>(r.read_by_json, []),
      createdAt: String(r.created_at),
    }));
  }

  createTask(input: {
    guildId: string;
    assigneeId: string;
    assigneeName: string;
    creatorName: string;
    title: string;
    dueAt?: string | null;
  }): StaffTaskRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO staff_tasks (guild_id, assignee_id, assignee_name, creator_name, title, due_at, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
      )
      .run(input.guildId, input.assigneeId, input.assigneeName, input.creatorName, input.title, input.dueAt ?? null, now);
    const r = this.db.prepare("SELECT * FROM staff_tasks WHERE id = ?").get(Number(res.lastInsertRowid)) as Record<string, unknown>;
    return {
      id: Number(r.id),
      guildId: String(r.guild_id),
      assigneeId: String(r.assignee_id),
      assigneeName: String(r.assignee_name),
      creatorName: String(r.creator_name),
      title: String(r.title),
      dueAt: r.due_at ? String(r.due_at) : null,
      status: String(r.status) as "open" | "done",
      createdAt: String(r.created_at),
    };
  }

  listTasks(guildId: string, limit = 60): StaffTaskRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM staff_tasks WHERE guild_id = ? ORDER BY status DESC, id DESC LIMIT ?")
      .all(guildId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      guildId: String(r.guild_id),
      assigneeId: String(r.assignee_id),
      assigneeName: String(r.assignee_name),
      creatorName: String(r.creator_name),
      title: String(r.title),
      dueAt: r.due_at ? String(r.due_at) : null,
      status: String(r.status) as "open" | "done",
      createdAt: String(r.created_at),
    }));
  }

  completeTask(guildId: string, id: number): void {
    this.db.prepare("UPDATE staff_tasks SET status = 'done' WHERE guild_id = ? AND id = ?").run(guildId, id);
  }

  addKudos(guildId: string, fromUserId: string, toUserId: string, toUsername: string, reason: string): number {
    const now = new Date();
    const monthKey = getWibDate(now).slice(0, 7);
    this.upsertStaffProfile({ guildId, userId: toUserId, username: toUsername });
    this.db
      .prepare(
        `INSERT INTO staff_kudos (guild_id, from_user_id, to_user_id, to_username, reason, month_key, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(guildId, fromUserId, toUserId, toUsername, reason, monthKey, now.toISOString());
    this.db
      .prepare("UPDATE staff_profiles SET kudos_count = kudos_count + 1 WHERE guild_id = ? AND user_id = ?")
      .run(guildId, toUserId);
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM staff_kudos WHERE guild_id = ? AND to_user_id = ? AND month_key = ?")
      .get(guildId, toUserId, monthKey) as { cnt: number };
    return Number(row?.cnt ?? 1);
  }

  listMonthlyKudosLeaders(guildId: string, monthKey = getWibDate().slice(0, 7)): Array<{
    userId: string;
    username: string;
    count: number;
  }> {
    const rows = this.db
      .prepare(
        `SELECT to_user_id, to_username, COUNT(*) AS cnt
         FROM staff_kudos WHERE guild_id = ? AND month_key = ?
         GROUP BY to_user_id ORDER BY cnt DESC LIMIT 10`
      )
      .all(guildId, monthKey) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      userId: String(r.to_user_id),
      username: String(r.to_username),
      count: Number(r.cnt),
    }));
  }

  addStaffAnonFeedback(guildId: string, content: string): number {
    const res = this.db
      .prepare("INSERT INTO staff_anon_feedback (guild_id, content, status, created_at) VALUES (?, ?, 'new', ?)")
      .run(guildId, content, new Date().toISOString());
    return Number(res.lastInsertRowid);
  }

  listStaffAnonFeedback(guildId: string, limit = 50): Array<{ id: number; content: string; status: string; createdAt: string }> {
    const rows = this.db
      .prepare("SELECT * FROM staff_anon_feedback WHERE guild_id = ? ORDER BY id DESC LIMIT ?")
      .all(guildId, limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: Number(r.id),
      content: String(r.content),
      status: String(r.status),
      createdAt: String(r.created_at),
    }));
  }

  // ================= WAVE 4C: OPEN RECRUITMENT (OPREC) =================

  createOprecApplication(input: {
    guildId: string;
    applicantId: string;
    applicantName: string;
    avatarUrl?: string | null;
    divisionId: string;
    divisionName: string;
    answers: Array<{ question: string; answer: string }>;
  }): OprecApplicationRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO oprec_applications (
          guild_id, applicant_id, applicant_name, avatar_url, division_id, division_name,
          answers_json, status, votes_up_json, votes_down_json, notes_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', '[]', '[]', '[]', ?, ?)`
      )
      .run(
        input.guildId,
        input.applicantId,
        input.applicantName,
        input.avatarUrl ?? null,
        input.divisionId,
        input.divisionName,
        JSON.stringify(input.answers),
        now,
        now
      );
    return this.getOprecApplication(input.guildId, Number(res.lastInsertRowid))!;
  }

  getOprecApplication(guildId: string, id: number): OprecApplicationRecord | null {
    const r = this.db
      .prepare("SELECT * FROM oprec_applications WHERE guild_id = ? AND id = ?")
      .get(guildId, id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: Number(r.id),
      guildId: String(r.guild_id),
      applicantId: String(r.applicant_id),
      applicantName: String(r.applicant_name),
      avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
      divisionId: String(r.division_id),
      divisionName: String(r.division_name),
      answers: parseJson(r.answers_json, []),
      status: String(r.status) as OprecApplicationRecord["status"],
      votesUp: parseJson(r.votes_up_json, []),
      votesDown: parseJson(r.votes_down_json, []),
      notes: parseJson(r.notes_json, []),
      interviewChannelId: r.interview_channel_id ? String(r.interview_channel_id) : null,
      reviewMessageId: r.review_message_id ? String(r.review_message_id) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  listOprecApplications(guildId: string, status?: string): OprecApplicationRecord[] {
    const rows =
      status && status !== "all"
        ? (this.db
            .prepare("SELECT * FROM oprec_applications WHERE guild_id = ? AND status = ? ORDER BY id DESC LIMIT 100")
            .all(guildId, status) as Array<Record<string, unknown>>)
        : (this.db
            .prepare("SELECT * FROM oprec_applications WHERE guild_id = ? ORDER BY id DESC LIMIT 100")
            .all(guildId) as Array<Record<string, unknown>>);
    return rows.map((r) => this.getOprecApplication(guildId, Number(r.id))!);
  }

  voteOprec(guildId: string, id: number, voterId: string, dir: "up" | "down"): OprecApplicationRecord | null {
    const app = this.getOprecApplication(guildId, id);
    if (!app) return null;
    const up = new Set(app.votesUp);
    const down = new Set(app.votesDown);
    if (dir === "up") {
      down.delete(voterId);
      if (up.has(voterId)) up.delete(voterId);
      else up.add(voterId);
    } else {
      up.delete(voterId);
      if (down.has(voterId)) down.delete(voterId);
      else down.add(voterId);
    }
    this.db
      .prepare("UPDATE oprec_applications SET votes_up_json = ?, votes_down_json = ?, updated_at = ? WHERE guild_id = ? AND id = ?")
      .run(JSON.stringify([...up]), JSON.stringify([...down]), new Date().toISOString(), guildId, id);
    return this.getOprecApplication(guildId, id);
  }

  updateOprecApplication(
    guildId: string,
    id: number,
    patch: {
      status?: OprecApplicationRecord["status"];
      interviewChannelId?: string | null;
      reviewMessageId?: string | null;
      addNote?: { author: string; text: string };
    }
  ): OprecApplicationRecord | null {
    const app = this.getOprecApplication(guildId, id);
    if (!app) return null;
    const notes = patch.addNote
      ? [...app.notes, { ...patch.addNote, at: new Date().toISOString() }]
      : app.notes;
    this.db
      .prepare(
        `UPDATE oprec_applications
         SET status = ?, interview_channel_id = ?, review_message_id = ?, notes_json = ?, updated_at = ?
         WHERE guild_id = ? AND id = ?`
      )
      .run(
        patch.status ?? app.status,
        patch.interviewChannelId !== undefined ? patch.interviewChannelId : app.interviewChannelId,
        patch.reviewMessageId !== undefined ? patch.reviewMessageId : app.reviewMessageId,
        JSON.stringify(notes),
        new Date().toISOString(),
        guildId,
        id
      );
    return this.getOprecApplication(guildId, id);
  }

  // ================= WAVE 4D: PARTNERSHIP CRM & ANON ASPIRATIONS =================

  createPartner(input: {
    guildId: string;
    serverName: string;
    picUserId: string;
    picUsername: string;
    backupPicId?: string | null;
    backupPicName?: string | null;
    inviteLink?: string | null;
    tags?: string[];
    status?: PartnerRecord["status"];
    adText?: string;
    notes?: string;
  }): PartnerRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO partners (
          guild_id, server_name, pic_user_id, pic_username, backup_pic_id, backup_pic_name,
          invite_link, invite_status, tags_json, status, strikes, ad_text, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'unknown', ?, ?, 0, ?, ?, ?)`
      )
      .run(
        input.guildId,
        input.serverName,
        input.picUserId,
        input.picUsername,
        input.backupPicId ?? null,
        input.backupPicName ?? null,
        input.inviteLink ?? null,
        JSON.stringify(input.tags ?? []),
        input.status ?? "pending",
        input.adText ?? "",
        input.notes ?? "",
        now
      );
    return this.getPartner(input.guildId, Number(res.lastInsertRowid))!;
  }

  getPartner(guildId: string, id: number): PartnerRecord | null {
    const r = this.db.prepare("SELECT * FROM partners WHERE guild_id = ? AND id = ?").get(guildId, id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: Number(r.id),
      guildId: String(r.guild_id),
      serverName: String(r.server_name),
      picUserId: String(r.pic_user_id),
      picUsername: String(r.pic_username),
      backupPicId: r.backup_pic_id ? String(r.backup_pic_id) : null,
      backupPicName: r.backup_pic_name ? String(r.backup_pic_name) : null,
      inviteLink: r.invite_link ? String(r.invite_link) : null,
      inviteStatus: String(r.invite_status) as PartnerRecord["inviteStatus"],
      tags: parseJson(r.tags_json, []),
      status: String(r.status) as PartnerRecord["status"],
      strikes: Number(r.strikes ?? 0),
      adText: String(r.ad_text ?? ""),
      notes: String(r.notes ?? ""),
      lastCheckedAt: r.last_checked_at ? String(r.last_checked_at) : null,
      createdAt: String(r.created_at),
    };
  }

  listPartners(guildId: string, status?: string): PartnerRecord[] {
    const rows =
      status && status !== "all"
        ? (this.db
            .prepare("SELECT * FROM partners WHERE guild_id = ? AND status = ? ORDER BY id DESC LIMIT 200")
            .all(guildId, status) as Array<Record<string, unknown>>)
        : (this.db
            .prepare("SELECT * FROM partners WHERE guild_id = ? ORDER BY id DESC LIMIT 200")
            .all(guildId) as Array<Record<string, unknown>>);
    return rows.map((r) => this.getPartner(guildId, Number(r.id))!);
  }

  updatePartner(
    guildId: string,
    id: number,
    patch: Partial<{
      serverName: string;
      picUserId: string;
      picUsername: string;
      inviteLink: string | null;
      inviteStatus: PartnerRecord["inviteStatus"];
      tags: string[];
      status: PartnerRecord["status"];
      strikes: number;
      adText: string;
      notes: string;
      lastCheckedAt: string | null;
    }>
  ): PartnerRecord | null {
    const cur = this.getPartner(guildId, id);
    if (!cur) return null;
    this.db
      .prepare(
        `UPDATE partners
         SET server_name = ?, pic_user_id = ?, pic_username = ?, invite_link = ?, invite_status = ?,
             tags_json = ?, status = ?, strikes = ?, ad_text = ?, notes = ?, last_checked_at = ?
         WHERE guild_id = ? AND id = ?`
      )
      .run(
        patch.serverName ?? cur.serverName,
        patch.picUserId ?? cur.picUserId,
        patch.picUsername ?? cur.picUsername,
        patch.inviteLink !== undefined ? patch.inviteLink : cur.inviteLink,
        patch.inviteStatus ?? cur.inviteStatus,
        JSON.stringify(patch.tags ?? cur.tags),
        patch.status ?? cur.status,
        patch.strikes ?? cur.strikes,
        patch.adText ?? cur.adText,
        patch.notes ?? cur.notes,
        patch.lastCheckedAt !== undefined ? patch.lastCheckedAt : cur.lastCheckedAt,
        guildId,
        id
      );
    return this.getPartner(guildId, id);
  }

  deletePartner(guildId: string, id: number): void {
    this.db.prepare("DELETE FROM partners WHERE guild_id = ? AND id = ?").run(guildId, id);
  }

  createAnonAspiration(input: {
    guildId: string;
    senderHash: string;
    senderUserId: string;
    category: string;
    text: string;
  }): AnonAspirationRecord {
    const now = new Date().toISOString();
    const msgs = [{ from: "member" as const, authorLabel: input.senderHash, text: input.text, at: now }];
    const res = this.db
      .prepare(
        `INSERT INTO anon_aspirations (guild_id, sender_hash, sender_user_id, category, status, messages_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'open', ?, ?, ?)`
      )
      .run(input.guildId, input.senderHash, input.senderUserId, input.category, JSON.stringify(msgs), now, now);
    return this.getAnonAspiration(input.guildId, Number(res.lastInsertRowid))!;
  }

  getAnonAspiration(guildId: string, id: number): AnonAspirationRecord | null {
    const r = this.db
      .prepare("SELECT * FROM anon_aspirations WHERE guild_id = ? AND id = ?")
      .get(guildId, id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: Number(r.id),
      guildId: String(r.guild_id),
      senderHash: String(r.sender_hash),
      senderUserId: String(r.sender_user_id),
      category: String(r.category),
      status: String(r.status) as "open" | "closed",
      messages: parseJson(r.messages_json, []),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  listAnonAspirations(guildId: string): AnonAspirationRecord[] {
    const rows = this.db
      .prepare("SELECT id FROM anon_aspirations WHERE guild_id = ? ORDER BY updated_at DESC LIMIT 100")
      .all(guildId) as Array<{ id: number }>;
    return rows.map((r) => this.getAnonAspiration(guildId, Number(r.id))!);
  }

  appendAnonMessage(
    guildId: string,
    id: number,
    msg: { from: "member" | "humas"; authorLabel: string; text: string }
  ): AnonAspirationRecord | null {
    const cur = this.getAnonAspiration(guildId, id);
    if (!cur) return null;
    const now = new Date().toISOString();
    const next = [...cur.messages, { ...msg, at: now }];
    this.db
      .prepare("UPDATE anon_aspirations SET messages_json = ?, updated_at = ? WHERE guild_id = ? AND id = ?")
      .run(JSON.stringify(next), now, guildId, id);
    return this.getAnonAspiration(guildId, id);
  }

  closeAnonAspiration(guildId: string, id: number): void {
    this.db
      .prepare("UPDATE anon_aspirations SET status = 'closed', updated_at = ? WHERE guild_id = ? AND id = ?")
      .run(new Date().toISOString(), guildId, id);
  }

  // ================= WAVE 4E: INVITE TRACKER & CAMPAIGNS =================

  recordInviteJoin(input: {
    guildId: string;
    memberId: string;
    inviterId: string | null;
    inviteCode: string | null;
    isFake: boolean;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO invite_members (guild_id, member_id, inviter_id, invite_code, is_fake, left_at, joined_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?)
         ON CONFLICT(guild_id, member_id) DO UPDATE SET
           inviter_id = COALESCE(excluded.inviter_id, invite_members.inviter_id),
           invite_code = COALESCE(excluded.invite_code, invite_members.invite_code),
           is_fake = excluded.is_fake,
           left_at = NULL,
           joined_at = excluded.joined_at`
      )
      .run(input.guildId, input.memberId, input.inviterId, input.inviteCode, input.isFake ? 1 : 0, now);
  }

  recordInviteLeave(guildId: string, memberId: string): { inviterId: string | null } {
    const row = this.db
      .prepare("SELECT inviter_id FROM invite_members WHERE guild_id = ? AND member_id = ?")
      .get(guildId, memberId) as { inviter_id?: string | null } | undefined;
    this.db
      .prepare("UPDATE invite_members SET left_at = ? WHERE guild_id = ? AND member_id = ?")
      .run(new Date().toISOString(), guildId, memberId);
    return { inviterId: row?.inviter_id ?? null };
  }

  adjustInviteBonus(guildId: string, userId: string, delta: number): number {
    this.db
      .prepare(
        `INSERT INTO invite_bonus (guild_id, user_id, bonus_count) VALUES (?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET bonus_count = bonus_count + excluded.bonus_count`
      )
      .run(guildId, userId, delta);
    const row = this.db
      .prepare("SELECT bonus_count FROM invite_bonus WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as { bonus_count: number };
    return Number(row?.bonus_count ?? 0);
  }

  getInviteStats(guildId: string, userId: string): InviteStatsRecord {
    const agg = this.db
      .prepare(
        `SELECT
           SUM(CASE WHEN left_at IS NULL AND is_fake = 0 THEN 1 ELSE 0 END) AS regular,
           SUM(CASE WHEN left_at IS NOT NULL THEN 1 ELSE 0 END) AS leftCnt,
           SUM(CASE WHEN left_at IS NULL AND is_fake = 1 THEN 1 ELSE 0 END) AS fake
         FROM invite_members WHERE guild_id = ? AND inviter_id = ?`
      )
      .get(guildId, userId) as Record<string, number | null>;
    const bonusRow = this.db
      .prepare("SELECT bonus_count FROM invite_bonus WHERE guild_id = ? AND user_id = ?")
      .get(guildId, userId) as { bonus_count?: number } | undefined;
    const regular = Number(agg?.regular ?? 0);
    const left = Number(agg?.leftCnt ?? 0);
    const fake = Number(agg?.fake ?? 0);
    const bonus = Number(bonusRow?.bonus_count ?? 0);
    return { userId, regular, left, fake, bonus, total: Math.max(0, regular + bonus) };
  }

  listInviteLeaderboard(guildId: string, limit = 15): InviteStatsRecord[] {
    const rows = this.db
      .prepare(
        `SELECT DISTINCT inviter_id AS uid FROM invite_members WHERE guild_id = ? AND inviter_id IS NOT NULL
         UNION
         SELECT user_id AS uid FROM invite_bonus WHERE guild_id = ?`
      )
      .all(guildId, guildId) as Array<{ uid: string }>;
    return rows
      .map((r) => this.getInviteStats(guildId, r.uid))
      .sort((a, b) => b.total - a.total || b.regular - a.regular)
      .slice(0, limit);
  }

  getCampaignBreakdown(guildId: string): Array<{ code: string; joins: number; active: number }> {
    const rows = this.db
      .prepare(
        `SELECT invite_code AS code,
                COUNT(*) AS joins,
                SUM(CASE WHEN left_at IS NULL AND is_fake = 0 THEN 1 ELSE 0 END) AS active
         FROM invite_members
         WHERE guild_id = ? AND invite_code IS NOT NULL
         GROUP BY invite_code ORDER BY joins DESC LIMIT 30`
      )
      .all(guildId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      code: String(r.code),
      joins: Number(r.joins ?? 0),
      active: Number(r.active ?? 0),
    }));
  }
}
