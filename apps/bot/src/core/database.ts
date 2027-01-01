import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  GuildConfigSchema,
  createDefaultGuildConfig,
  type GuildConfig,
  type UploadedAsset,
} from "@merra/shared";
import { PHASE2_MIGRATION_SQL, Phase2Store } from "./phase2-db.js";
import { PHASE3_MIGRATION_SQL, Phase3Store } from "./phase3-db.js";
import { PHASE4_MIGRATION_SQL, Phase4Store } from "./phase4-db.js";
import { PHASE4_OPS_MIGRATION_SQL, Phase4OpsStore } from "./phase4-ops-db.js";

export class MerraDatabase {
  private readonly db: DatabaseSync;
  public readonly p2: Phase2Store;
  public readonly p3: Phase3Store;
  public readonly p4: Phase4Store;
  public readonly p4ops: Phase4OpsStore;
  private readonly cache = new Map<string, GuildConfig>();

  constructor(dataDir: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    const dbPath = path.join(dataDir, "merra.db");
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.migrate();
    this.p2 = new Phase2Store(this.db);
    this.p3 = new Phase3Store(this.db);
    this.p4 = new Phase4Store(this.db);
    this.p4ops = new Phase4OpsStore(this.db);
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.db
      .prepare("SELECT version FROM schema_migrations")
      .all() as Array<{ version: number }>;
    const applied = new Set(appliedRows.map((r) => Number(r.version)));

    const migrations: Array<{ version: number; name: string; sql: string }> = [
      {
        version: 1,
        name: "init_core_tables",
        sql: `
          CREATE TABLE IF NOT EXISTS guild_configs (
            guild_id TEXT PRIMARY KEY,
            config_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS assets (
            id TEXT PRIMARY KEY,
            guild_id TEXT NOT NULL,
            name TEXT NOT NULL,
            kind TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            is_animated INTEGER NOT NULL DEFAULT 0,
            filename TEXT NOT NULL,
            url TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            discord_emoji_id TEXT,
            discord_emoji_name TEXT,
            created_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_assets_guild ON assets (guild_id);
          CREATE TABLE IF NOT EXISTS audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            guild_id TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            actor_name TEXT NOT NULL,
            action TEXT NOT NULL,
            detail_json TEXT,
            created_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_audit_guild ON audit_logs (guild_id, created_at DESC);
        `,
      },
      {
        version: 2,
        name: "config_snapshots",
        sql: `
          CREATE TABLE IF NOT EXISTS config_snapshots (
            id TEXT PRIMARY KEY,
            guild_id TEXT NOT NULL,
            name TEXT NOT NULL,
            config_json TEXT NOT NULL,
            created_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_snapshots_guild ON config_snapshots (guild_id, created_at DESC);
        `,
      },
      {
        version: 3,
        name: "phase2_member_suite",
        sql: PHASE2_MIGRATION_SQL,
      },
      {
        version: 4,
        name: "phase3_voice_level_music",
        sql: PHASE3_MIGRATION_SQL,
      },
      {
        version: 5,
        name: "phase4_moderation_cases",
        sql: PHASE4_MIGRATION_SQL,
      },
      {
        version: 6,
        name: "phase4_ops_suite",
        sql: PHASE4_OPS_MIGRATION_SQL,
      },
    ];

    const insertMig = this.db.prepare(
      "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)"
    );
    for (const m of migrations) {
      if (applied.has(m.version)) continue;
      this.db.exec(m.sql);
      insertMig.run(m.version, m.name, new Date().toISOString());
    }
  }

  getSchemaVersion(): number {
    const row = this.db
      .prepare("SELECT MAX(version) as v FROM schema_migrations")
      .get() as { v: number | null } | undefined;
    return Number(row?.v ?? 0);
  }

  ping(): boolean {
    const row = this.db.prepare("SELECT 1 as ok").get() as { ok: number } | undefined;
    return row?.ok === 1;
  }

  getGuildConfig(guildId: string, defaultServerName?: string): GuildConfig {
    const cached = this.cache.get(guildId);
    if (cached) return cached;

    const row = this.db
      .prepare("SELECT config_json FROM guild_configs WHERE guild_id = ?")
      .get(guildId) as { config_json: string } | undefined;

    if (!row) {
      const fresh = createDefaultGuildConfig(guildId, defaultServerName);
      this.saveGuildConfig(fresh);
      return fresh;
    }

    const parsed = GuildConfigSchema.safeParse(JSON.parse(row.config_json));
    if (!parsed.success) {
      const fallback = createDefaultGuildConfig(guildId, defaultServerName);
      this.saveGuildConfig(fallback);
      return fallback;
    }

    this.cache.set(guildId, parsed.data);
    return parsed.data;
  }

  saveGuildConfig(config: GuildConfig): GuildConfig {
    const validated = GuildConfigSchema.parse({
      ...config,
      updatedAt: new Date().toISOString(),
    });
    this.db
      .prepare(
        `INSERT INTO guild_configs (guild_id, config_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(guild_id) DO UPDATE SET
           config_json = excluded.config_json,
           updated_at = excluded.updated_at`
      )
      .run(validated.guildId, JSON.stringify(validated), validated.updatedAt);

    this.cache.set(validated.guildId, validated);
    return validated;
  }

  listAssets(guildId: string): UploadedAsset[] {
    const rows = this.db
      .prepare("SELECT * FROM assets WHERE guild_id = ? ORDER BY created_at DESC")
      .all(guildId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      name: String(r.name),
      kind: r.kind as UploadedAsset["kind"],
      mimeType: String(r.mime_type),
      isAnimated: Boolean(r.is_animated),
      filename: String(r.filename),
      url: String(r.url),
      sizeBytes: Number(r.size_bytes),
      discordEmojiId: r.discord_emoji_id ? String(r.discord_emoji_id) : null,
      discordEmojiName: r.discord_emoji_name ? String(r.discord_emoji_name) : null,
      createdAt: String(r.created_at),
    }));
  }

  listAllFontAssets(): UploadedAsset[] {
    const rows = this.db
      .prepare("SELECT * FROM assets WHERE kind = 'font' ORDER BY created_at ASC")
      .all() as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      name: String(r.name),
      kind: r.kind as UploadedAsset["kind"],
      mimeType: String(r.mime_type),
      isAnimated: Boolean(r.is_animated),
      filename: String(r.filename),
      url: String(r.url),
      sizeBytes: Number(r.size_bytes),
      discordEmojiId: r.discord_emoji_id ? String(r.discord_emoji_id) : null,
      discordEmojiName: r.discord_emoji_name ? String(r.discord_emoji_name) : null,
      createdAt: String(r.created_at),
    }));
  }

  getAsset(assetId: string): UploadedAsset | null {
    const r = this.db.prepare("SELECT * FROM assets WHERE id = ?").get(assetId) as
      | Record<string, unknown>
      | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      guildId: String(r.guild_id),
      name: String(r.name),
      kind: r.kind as UploadedAsset["kind"],
      mimeType: String(r.mime_type),
      isAnimated: Boolean(r.is_animated),
      filename: String(r.filename),
      url: String(r.url),
      sizeBytes: Number(r.size_bytes),
      discordEmojiId: r.discord_emoji_id ? String(r.discord_emoji_id) : null,
      discordEmojiName: r.discord_emoji_name ? String(r.discord_emoji_name) : null,
      createdAt: String(r.created_at),
    };
  }

  insertAsset(asset: UploadedAsset): UploadedAsset {
    this.db
      .prepare(
        `INSERT INTO assets (
          id, guild_id, name, kind, mime_type, is_animated,
          filename, url, size_bytes, discord_emoji_id, discord_emoji_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        asset.id,
        asset.guildId,
        asset.name,
        asset.kind,
        asset.mimeType,
        asset.isAnimated ? 1 : 0,
        asset.filename,
        asset.url,
        asset.sizeBytes,
        asset.discordEmojiId ?? null,
        asset.discordEmojiName ?? null,
        asset.createdAt
      );
    return asset;
  }

  updateAssetEmoji(assetId: string, emojiId: string, emojiName: string): void {
    this.db
      .prepare("UPDATE assets SET discord_emoji_id = ?, discord_emoji_name = ? WHERE id = ?")
      .run(emojiId, emojiName, assetId);
  }

  deleteAsset(assetId: string): UploadedAsset | null {
    const existing = this.getAsset(assetId);
    if (!existing) return null;
    this.db.prepare("DELETE FROM assets WHERE id = ?").run(assetId);
    return existing;
  }

  addAuditLog(
    guildId: string,
    actorId: string,
    actorName: string,
    action: string,
    detail?: unknown
  ): void {
    this.db
      .prepare(
        `INSERT INTO audit_logs (guild_id, actor_id, actor_name, action, detail_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        guildId,
        actorId,
        actorName,
        action,
        detail ? JSON.stringify(detail) : null,
        new Date().toISOString()
      );
  }

  listAuditLogs(guildId: string, limit = 50): Array<{
    id: number;
    guildId: string;
    actorId: string;
    actorName: string;
    action: string;
    detail: unknown;
    createdAt: string;
  }> {
    const rows = this.db
      .prepare("SELECT * FROM audit_logs WHERE guild_id = ? ORDER BY id DESC LIMIT ?")
      .all(guildId, limit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: Number(r.id),
      guildId: String(r.guild_id),
      actorId: String(r.actor_id),
      actorName: String(r.actor_name),
      action: String(r.action),
      detail: r.detail_json ? JSON.parse(String(r.detail_json)) : null,
      createdAt: String(r.created_at),
    }));
  }

  listSnapshots(guildId: string): Array<{ id: string; guildId: string; name: string; createdAt: string }> {
    const rows = this.db
      .prepare("SELECT id, guild_id, name, created_at FROM config_snapshots WHERE guild_id = ? ORDER BY created_at DESC")
      .all(guildId) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      guildId: String(r.guild_id),
      name: String(r.name),
      createdAt: String(r.created_at),
    }));
  }

  createSnapshot(id: string, guildId: string, name: string, config: GuildConfig): {
    id: string;
    guildId: string;
    name: string;
    createdAt: string;
  } {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO config_snapshots (id, guild_id, name, config_json, created_at) VALUES (?, ?, ?, ?, ?)"
      )
      .run(id, guildId, name, JSON.stringify(config), createdAt);
    return { id, guildId, name, createdAt };
  }

  getSnapshot(snapshotId: string, guildId: string): { id: string; name: string; config: GuildConfig } | null {
    const row = this.db
      .prepare("SELECT id, name, config_json FROM config_snapshots WHERE id = ? AND guild_id = ?")
      .get(snapshotId, guildId) as { id: string; name: string; config_json: string } | undefined;
    if (!row) return null;
    const parsed = GuildConfigSchema.safeParse({ ...JSON.parse(row.config_json), guildId });
    if (!parsed.success) return null;
    return { id: row.id, name: row.name, config: parsed.data };
  }

  deleteSnapshot(snapshotId: string, guildId: string): boolean {
    const res = this.db
      .prepare("DELETE FROM config_snapshots WHERE id = ? AND guild_id = ?")
      .run(snapshotId, guildId);
    return Number(res.changes) > 0;
  }

  createSafeBackup(destPath: string): void {
    if (fs.existsSync(destPath)) {
      fs.unlinkSync(destPath);
    }
    const escaped = destPath.replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${escaped}';`);
  }

  close(): void {
    this.db.close();
  }
}
