import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PermissionFlagsBits } from "discord.js";
import { requireAdmin, requireStaff } from "../auth.js";
import type { AppHono, RouteDeps } from "./types.js";

export function registerOpsRoutes(api: AppHono, deps: RouteDeps): void {
  const { env, db, bot, eventsBus } = deps;

  api.get("/guilds/:guildId/diagnostics", requireAdmin(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const checks: Array<{ key: string; label: string; ok: boolean; detail: string }> = [
      {
        key: "discord_token",
        label: "Discord Bot Token",
        ok: Boolean(env.discordToken && env.discordToken !== "your_bot_token_here"),
        detail: bot.isOnline
          ? `Connected as ${bot.client.user?.tag}`
          : "Not connected (Studio-Only Mode)",
      },
      {
        key: "oauth",
        label: "Discord OAuth2",
        ok: Boolean(env.discordClientId && env.discordClientSecret),
        detail:
          env.discordClientId && env.discordClientSecret
            ? "Client ID & Secret configured"
            : "Set DISCORD_CLIENT_ID & DISCORD_CLIENT_SECRET in .env",
      },
      {
        key: "jwt_secret",
        label: "Strong JWT Secret",
        ok: env.jwtSecret !== "project-merra-dev-secret-change-me" && env.jwtSecret.length >= 16,
        detail:
          env.jwtSecret !== "project-merra-dev-secret-change-me" && env.jwtSecret.length >= 16
            ? "Custom secret configured"
            : "Still using default dev secret — change before VPS deploy",
      },
      {
        key: "dev_bypass",
        label: "Auth Enforcement (DEV_BYPASS_AUTH=false)",
        ok: !env.devBypassAuth,
        detail: env.devBypassAuth
          ? "Bypass enabled for local dev — disable in production"
          : "Enforced (Discord OAuth2 required)",
      },
    ];

    const guild = bot.isOnline ? bot.client.guilds.cache.get(guildId) : null;
    const permissions: Array<{ name: string; ok: boolean }> = [];
    if (guild) {
      const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
      if (me) {
        const needed: Array<[string, bigint]> = [
          ["Send Messages", PermissionFlagsBits.SendMessages],
          ["Embed Links", PermissionFlagsBits.EmbedLinks],
          ["Attach Files", PermissionFlagsBits.AttachFiles],
          ["Manage Roles", PermissionFlagsBits.ManageRoles],
          ["Manage Channels", PermissionFlagsBits.ManageChannels],
          ["Manage Guild", PermissionFlagsBits.ManageGuild],
        ];
        for (const [name, bit] of needed) {
          permissions.push({ name, ok: me.permissions.has(bit) });
        }
      }
    }

    return c.json({ checks, guildLive: Boolean(guild), permissions, commands: bot.listCommands() });
  });

  api.post("/guilds/:guildId/commands/sync", requireAdmin(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const user = c.get("user");
    if (!bot.isOnline) {
      return c.json({ error: "Bot is offline — set DISCORD_TOKEN in .env first." }, 400);
    }
    const targetGuild = bot.client.guilds.cache.has(guildId) ? guildId : undefined;
    const res = await bot.forceSyncCommands(targetGuild);
    db.addAuditLog(guildId, user.id, user.username, "commands.sync", res);
    return c.json({ ok: true, ...res });
  });

  api.post("/guilds/:guildId/schedules/:scheduleId/run", requireAdmin(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const scheduleId = c.req.param("scheduleId")!;
    const messageId = await bot.runScheduledPostNow(guildId, scheduleId);
    return c.json({ ok: true, messageId });
  });

  api.post("/guilds/:guildId/stats-counters/sync", requireAdmin(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const updated = await bot.syncStatsCounters(guildId);
    return c.json({ ok: true, updated });
  });

  api.get("/guilds/:guildId/audit", requireAdmin(), (c) => {
    const guildId = c.req.param("guildId")!;
    return c.json({ logs: db.listAuditLogs(guildId) });
  });

  api.get("/guilds/:guildId/events", requireStaff(), (c) => {
    const guildId = c.req.param("guildId")!;
    return c.json({ events: eventsBus.list(guildId) });
  });

  api.delete("/guilds/:guildId/events", requireAdmin(), (c) => {
    const guildId = c.req.param("guildId")!;
    eventsBus.clear(guildId);
    return c.json({ ok: true });
  });

  // Safe atomic SQLite WAL backup using VACUUM INTO
  api.get("/guilds/:guildId/backup/db", requireAdmin(), async (c) => {
    const stamp = new Date().toISOString().slice(0, 10);
    const tmpPath = path.join(os.tmpdir(), `merra-backup-${Date.now()}.db`);
    try {
      db.createSafeBackup(tmpPath);
      const buf = await fs.promises.readFile(tmpPath);
      return c.body(new Uint8Array(buf), 200, {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="merra-backup-${stamp}.db"`,
      });
    } finally {
      await fs.promises.unlink(tmpPath).catch(() => {});
    }
  });

  api.post("/guilds/:guildId/bot-profile", requireAdmin(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const user = c.get("user");
    if (!bot.isOnline || !bot.client.user) {
      return c.json({ error: "Bot is offline — set DISCORD_TOKEN in .env first." }, 400);
    }
    const body = (await c.req.json()) as {
      nickname?: string;
      avatarAssetId?: string;
      bannerAssetId?: string;
    };

    const updated: string[] = [];
    if (body.nickname !== undefined) {
      const guild = bot.client.guilds.cache.get(guildId);
      const me = guild?.members.me ?? (await guild?.members.fetchMe().catch(() => null));
      if (me) {
        await me.setNickname(body.nickname.trim() || null);
        updated.push("nickname");
      }
    }

    if (body.avatarAssetId) {
      const asset = db.getAsset(body.avatarAssetId);
      if (asset) {
        const fullPath = path.join(env.uploadsDir, asset.filename);
        if (fs.existsSync(fullPath)) {
          await bot.client.user.setAvatar(fs.readFileSync(fullPath));
          updated.push("avatar");
        }
      }
    }

    if (body.bannerAssetId) {
      const asset = db.getAsset(body.bannerAssetId);
      if (asset) {
        const fullPath = path.join(env.uploadsDir, asset.filename);
        if (fs.existsSync(fullPath)) {
          await bot.client.user.setBanner(fs.readFileSync(fullPath));
          updated.push("banner");
        }
      }
    }

    db.addAuditLog(guildId, user.id, user.username, "bot.profile_update", { updated });
    eventsBus.emit(
      guildId,
      "success",
      "BotProfile",
      `Updated bot ${updated.join(", ") || "profile"}`
    );
    return c.json({ ok: true, updated });
  });
}
