import type { DatabaseSync } from "node:sqlite";

export const PHASE4_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS mod_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  target_username TEXT NOT NULL,
  moderator_id TEXT NOT NULL,
  moderator_name TEXT NOT NULL,
  approver_id TEXT,
  approver_name TEXT,
  rule_code TEXT NOT NULL,
  pasal_label TEXT NOT NULL,
  points_added INTEGER NOT NULL DEFAULT 1,
  total_points_after INTEGER NOT NULL DEFAULT 1,
  action_type TEXT NOT NULL,
  action_label TEXT NOT NULL,
  reason TEXT NOT NULL,
  evidence_url TEXT,
  status TEXT NOT NULL DEFAULT 'executed',
  expires_at TEXT,
  unban_at TEXT,
  unbanned_at TEXT,
  appeal_note TEXT,
  log_message_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mod_cases_guild ON mod_cases (guild_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mod_cases_target ON mod_cases (guild_id, target_user_id, status);
CREATE INDEX IF NOT EXISTS idx_mod_cases_unban ON mod_cases (status, unban_at);

CREATE TABLE IF NOT EXISTS mod_staff_evals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  target_staff_id TEXT NOT NULL,
  target_staff_name TEXT NOT NULL,
  evaluator_id TEXT NOT NULL,
  evaluator_name TEXT NOT NULL,
  rule_code TEXT NOT NULL,
  rule_title TEXT NOT NULL,
  sanction TEXT NOT NULL,
  notes TEXT NOT NULL,
  evidence_url TEXT,
  status TEXT NOT NULL DEFAULT 'recorded',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mod_staff_evals_guild ON mod_staff_evals (guild_id, created_at DESC);
`;

export type ModCaseStatus = "executed" | "pending_approval" | "rejected" | "appealed" | "expired";

export interface ModCaseRecord {
  id: number;
  guildId: string;
  targetUserId: string;
  targetUsername: string;
  moderatorId: string;
  moderatorName: string;
  approverId: string | null;
  approverName: string | null;
  ruleCode: string;
  pasalLabel: string;
  pointsAdded: number;
  totalPointsAfter: number;
  actionType: string;
  actionLabel: string;
  reason: string;
  evidenceUrl: string | null;
  status: ModCaseStatus;
  expiresAt: string | null;
  unbanAt: string | null;
  unbannedAt: string | null;
  appealNote: string | null;
  logMessageId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ModStaffEvalRecord {
  id: number;
  guildId: string;
  targetStaffId: string;
  targetStaffName: string;
  evaluatorId: string;
  evaluatorName: string;
  ruleCode: string;
  ruleTitle: string;
  sanction: string;
  notes: string;
  evidenceUrl: string | null;
  status: "recorded" | "resolved" | "revoked";
  createdAt: string;
}

function mapCaseRow(r: Record<string, unknown>): ModCaseRecord {
  return {
    id: Number(r.id),
    guildId: String(r.guild_id),
    targetUserId: String(r.target_user_id),
    targetUsername: String(r.target_username),
    moderatorId: String(r.moderator_id),
    moderatorName: String(r.moderator_name),
    approverId: r.approver_id ? String(r.approver_id) : null,
    approverName: r.approver_name ? String(r.approver_name) : null,
    ruleCode: String(r.rule_code),
    pasalLabel: String(r.pasal_label),
    pointsAdded: Number(r.points_added),
    totalPointsAfter: Number(r.total_points_after),
    actionType: String(r.action_type),
    actionLabel: String(r.action_label),
    reason: String(r.reason),
    evidenceUrl: r.evidence_url ? String(r.evidence_url) : null,
    status: String(r.status) as ModCaseStatus,
    expiresAt: r.expires_at ? String(r.expires_at) : null,
    unbanAt: r.unban_at ? String(r.unban_at) : null,
    unbannedAt: r.unbanned_at ? String(r.unbanned_at) : null,
    appealNote: r.appeal_note ? String(r.appeal_note) : null,
    logMessageId: r.log_message_id ? String(r.log_message_id) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function mapStaffEvalRow(r: Record<string, unknown>): ModStaffEvalRecord {
  return {
    id: Number(r.id),
    guildId: String(r.guild_id),
    targetStaffId: String(r.target_staff_id),
    targetStaffName: String(r.target_staff_name),
    evaluatorId: String(r.evaluator_id),
    evaluatorName: String(r.evaluator_name),
    ruleCode: String(r.rule_code),
    ruleTitle: String(r.rule_title),
    sanction: String(r.sanction),
    notes: String(r.notes),
    evidenceUrl: r.evidence_url ? String(r.evidence_url) : null,
    status: String(r.status) as "recorded" | "resolved" | "revoked",
    createdAt: String(r.created_at),
  };
}

export class Phase4Store {
  constructor(private readonly db: DatabaseSync) {}

  getActivePointsForUser(guildId: string, targetUserId: string): number {
    const now = new Date().toISOString();
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(points_added), 0) AS total
         FROM mod_cases
         WHERE guild_id = ? AND target_user_id = ? AND status = 'executed'
           AND (expires_at IS NULL OR expires_at > ?)`
      )
      .get(guildId, targetUserId, now) as { total: number } | undefined;
    return Number(row?.total ?? 0);
  }

  createCase(input: {
    guildId: string;
    targetUserId: string;
    targetUsername: string;
    moderatorId: string;
    moderatorName: string;
    approverId?: string | null;
    approverName?: string | null;
    ruleCode: string;
    pasalLabel: string;
    pointsAdded: number;
    totalPointsAfter: number;
    actionType: string;
    actionLabel: string;
    reason: string;
    evidenceUrl?: string | null;
    status?: ModCaseStatus;
    expiresAt?: string | null;
    unbanAt?: string | null;
    logMessageId?: string | null;
  }): ModCaseRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO mod_cases (
          guild_id, target_user_id, target_username, moderator_id, moderator_name,
          approver_id, approver_name, rule_code, pasal_label, points_added, total_points_after,
          action_type, action_label, reason, evidence_url, status,
          expires_at, unban_at, log_message_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.guildId,
        input.targetUserId,
        input.targetUsername,
        input.moderatorId,
        input.moderatorName,
        input.approverId ?? null,
        input.approverName ?? null,
        input.ruleCode,
        input.pasalLabel,
        input.pointsAdded,
        input.totalPointsAfter,
        input.actionType,
        input.actionLabel,
        input.reason,
        input.evidenceUrl ?? null,
        input.status ?? "executed",
        input.expiresAt ?? null,
        input.unbanAt ?? null,
        input.logMessageId ?? null,
        now,
        now
      );
    const id = Number(res.lastInsertRowid);
    return this.getCaseById(input.guildId, id)!;
  }

  getCaseById(guildId: string, id: number): ModCaseRecord | null {
    const row = this.db
      .prepare("SELECT * FROM mod_cases WHERE guild_id = ? AND id = ?")
      .get(guildId, id) as Record<string, unknown> | undefined;
    return row ? mapCaseRow(row) : null;
  }

  listCases(
    guildId: string,
    opts?: { targetUserId?: string; status?: string; limit?: number }
  ): ModCaseRecord[] {
    const clauses = ["guild_id = ?"];
    const args: Array<string | number> = [guildId];
    if (opts?.targetUserId) {
      clauses.push("target_user_id = ?");
      args.push(opts.targetUserId);
    }
    if (opts?.status && opts.status !== "all") {
      clauses.push("status = ?");
      args.push(opts.status);
    }
    const limit = Math.min(Math.max(opts?.limit ?? 100, 1), 500);
    args.push(limit);
    const rows = this.db
      .prepare(
        `SELECT * FROM mod_cases WHERE ${clauses.join(" AND ")} ORDER BY created_at DESC LIMIT ?`
      )
      .all(...args) as Array<Record<string, unknown>>;
    return rows.map(mapCaseRow);
  }

  updateCase(
    guildId: string,
    id: number,
    patch: {
      status?: ModCaseStatus;
      approverId?: string | null;
      approverName?: string | null;
      appealNote?: string | null;
      unbannedAt?: string | null;
      logMessageId?: string | null;
      totalPointsAfter?: number;
    }
  ): ModCaseRecord | null {
    const existing = this.getCaseById(guildId, id);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE mod_cases
         SET status = ?, approver_id = ?, approver_name = ?, appeal_note = ?,
             unbanned_at = ?, log_message_id = ?, total_points_after = ?, updated_at = ?
         WHERE guild_id = ? AND id = ?`
      )
      .run(
        patch.status ?? existing.status,
        patch.approverId !== undefined ? patch.approverId : existing.approverId,
        patch.approverName !== undefined ? patch.approverName : existing.approverName,
        patch.appealNote !== undefined ? patch.appealNote : existing.appealNote,
        patch.unbannedAt !== undefined ? patch.unbannedAt : existing.unbannedAt,
        patch.logMessageId !== undefined ? patch.logMessageId : existing.logMessageId,
        patch.totalPointsAfter !== undefined ? patch.totalPointsAfter : existing.totalPointsAfter,
        now,
        guildId,
        id
      );
    return this.getCaseById(guildId, id);
  }

  listDueTempBans(nowIso = new Date().toISOString()): ModCaseRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM mod_cases
         WHERE status = 'executed' AND unban_at IS NOT NULL AND unbanned_at IS NULL AND unban_at <= ?
         ORDER BY unban_at ASC LIMIT 50`
      )
      .all(nowIso) as Array<Record<string, unknown>>;
    return rows.map(mapCaseRow);
  }

  createStaffEval(input: {
    guildId: string;
    targetStaffId: string;
    targetStaffName: string;
    evaluatorId: string;
    evaluatorName: string;
    ruleCode: string;
    ruleTitle: string;
    sanction: string;
    notes: string;
    evidenceUrl?: string | null;
  }): ModStaffEvalRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        `INSERT INTO mod_staff_evals (
          guild_id, target_staff_id, target_staff_name, evaluator_id, evaluator_name,
          rule_code, rule_title, sanction, notes, evidence_url, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recorded', ?)`
      )
      .run(
        input.guildId,
        input.targetStaffId,
        input.targetStaffName,
        input.evaluatorId,
        input.evaluatorName,
        input.ruleCode,
        input.ruleTitle,
        input.sanction,
        input.notes,
        input.evidenceUrl ?? null,
        now
      );
    const id = Number(res.lastInsertRowid);
    const row = this.db
      .prepare("SELECT * FROM mod_staff_evals WHERE id = ?")
      .get(id) as Record<string, unknown>;
    return mapStaffEvalRow(row);
  }

  listStaffEvals(guildId: string, limit = 100): ModStaffEvalRecord[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM mod_staff_evals WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?"
      )
      .all(guildId, Math.min(Math.max(limit, 1), 200)) as Array<Record<string, unknown>>;
    return rows.map(mapStaffEvalRow);
  }

  updateStaffEvalStatus(
    guildId: string,
    id: number,
    status: "recorded" | "resolved" | "revoked"
  ): ModStaffEvalRecord | null {
    this.db
      .prepare("UPDATE mod_staff_evals SET status = ? WHERE guild_id = ? AND id = ?")
      .run(status, guildId, id);
    const row = this.db
      .prepare("SELECT * FROM mod_staff_evals WHERE guild_id = ? AND id = ?")
      .get(guildId, id) as Record<string, unknown> | undefined;
    return row ? mapStaffEvalRow(row) : null;
  }

  getModStats(guildId: string): {
    totalCases: number;
    executedCases: number;
    pendingApprovals: number;
    appealedCases: number;
    staffEvals: number;
  } {
    const counts = this.db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'executed' THEN 1 ELSE 0 END) AS executed,
           SUM(CASE WHEN status = 'pending_approval' THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status = 'appealed' THEN 1 ELSE 0 END) AS appealed
         FROM mod_cases WHERE guild_id = ?`
      )
      .get(guildId) as Record<string, number | null>;
    const evalRow = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM mod_staff_evals WHERE guild_id = ?")
      .get(guildId) as { cnt: number };
    return {
      totalCases: Number(counts?.total ?? 0),
      executedCases: Number(counts?.executed ?? 0),
      pendingApprovals: Number(counts?.pending ?? 0),
      appealedCases: Number(counts?.appealed ?? 0),
      staffEvals: Number(evalRow?.cnt ?? 0),
    };
  }
}
