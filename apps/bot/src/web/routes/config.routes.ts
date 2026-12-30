import crypto from "node:crypto";
import { ChannelType } from "discord.js";
import { GuildConfigSchema, getPlanLimits } from "@merra/shared";
import { requireAdmin, requireStaff, resolveGuildRole } from "../auth.js";
import type { AppHono, RouteDeps } from "./types.js";

export function registerConfigRoutes(api: AppHono, deps: RouteDeps): void {
  const { env, db, bot, eventsBus, getIo } = deps;

  api.get("/guilds", (c) => {
    const user = c.get("user");
    if (bot.isOnline && bot.client.guilds.cache.size > 0) {
      const list = bot.client.guilds.cache
        .filter((g) => resolveGuildRole(user, g.id, db) !== "member")
        .map((g) => ({
          id: g.id,
          name: g.name,
          iconUrl: g.iconURL({ size: 128 }),
          memberCount: g.memberCount,
          live: true,
        }));
      return c.json({ guilds: list });
    }

    const fallbackId = env.discordGuildId || "studio-sandbox";
    const cfg = db.getGuildConfig(fallbackId, "Studio Sandbox");
    return c.json({
      guilds: [
        {
          id: fallbackId,
          name: cfg.brand.serverName || "Studio Sandbox",
          iconUrl: null,
          memberCount: 0,
          live: false,
        },
      ],
    });
  });

  api.get("/guilds/:guildId/discord-meta", (c) => {
    const guildId = c.req.param("guildId");
    const guild = bot.isOnline ? bot.client.guilds.cache.get(guildId) : null;
    if (!guild) {
      return c.json({ live: false, channels: [], roles: [], emojis: [] });
    }

    const channels = guild.channels.cache
      .filter(
        (ch) =>
          ch.type === ChannelType.GuildText ||
          ch.type === ChannelType.GuildAnnouncement ||
          ch.type === ChannelType.GuildForum ||
          ch.type === ChannelType.GuildVoice
      )
      .map((ch) => ({
        id: ch.id,
        name: ch.name,
        type: ch.type,
        availableTags:
          ch.type === ChannelType.GuildForum
            ? ch.availableTags.map((t) => ({ id: t.id, name: t.name }))
            : [],
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const roles = guild.roles.cache
      .filter((r) => r.id !== guild.id)
      .sort((a, b) => b.position - a.position)
      .map((r) => ({ id: r.id, name: r.name, color: r.hexColor }));

    const emojis = guild.emojis.cache.map((e) => ({
      id: e.id,
      name: e.name ?? "emoji",
      animated: Boolean(e.animated),
      value: e.animated ? `<a:${e.name}:${e.id}>` : `<:${e.name}:${e.id}>`,
      url: e.imageURL(),
    }));

    return c.json({ live: true, channels, roles, emojis });
  });

  api.get("/guilds/:guildId/config", (c) => {
    const guildId = c.req.param("guildId");
    const guildName = bot.isOnline ? bot.client.guilds.cache.get(guildId)?.name : undefined;
    const config = db.getGuildConfig(guildId, guildName);
    return c.json({ config });
  });

  api.put("/guilds/:guildId/config", requireStaff(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const user = c.get("user");
    const body = await c.req.json();
    const existing = db.getGuildConfig(guildId);
    const sanitized =
      user.role === "designer"
        ? { ...body, guildId, teamAccess: existing.teamAccess, webhooks: existing.webhooks }
        : { ...body, guildId };
    const parsed = GuildConfigSchema.safeParse(sanitized);
    if (!parsed.success) {
      return c.json({ error: "Invalid configuration", details: parsed.error.flatten() }, 400);
    }

    // Enforce per-guild SaaS plan limits (unlimited for default/owner servers)
    const limits = getPlanLimits(existing.plan);
    if (parsed.data.responders.length > limits.maxResponders) {
      return c.json({ error: `Plan limit reached: max ${limits.maxResponders} auto-responders.` }, 403);
    }
    if (parsed.data.scheduledPosts.length > limits.maxScheduledPosts) {
      return c.json({ error: `Plan limit reached: max ${limits.maxScheduledPosts} scheduled posts.` }, 403);
    }
    if (parsed.data.webhooks.length > limits.maxWebhooks) {
      return c.json({ error: `Plan limit reached: max ${limits.maxWebhooks} webhooks.` }, 403);
    }
    if (Object.keys(parsed.data.cards).length > limits.maxCards) {
      return c.json({ error: `Plan limit reached: max ${limits.maxCards} custom cards.` }, 403);
    }
    if (Object.keys(parsed.data.templates).length > limits.maxTemplates) {
      return c.json({ error: `Plan limit reached: max ${limits.maxTemplates} templates.` }, 403);
    }

    const saved = db.saveGuildConfig(parsed.data);
    db.addAuditLog(guildId, user.id, user.username, "config.update");
    bot.applyPresence(guildId);
    eventsBus.emit(guildId, "info", "Dashboard", `${user.username} saved server configuration`);
    getIo()?.to(`guild:${guildId}`).emit("config:updated", saved);
    return c.json({ config: saved });
  });

  api.get("/guilds/:guildId/config/export", requireAdmin(), (c) => {
    const guildId = c.req.param("guildId")!;
    const config = db.getGuildConfig(guildId);
    return c.body(JSON.stringify(config, null, 2), 200, {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="merra-config-${guildId}.json"`,
    });
  });

  api.post("/guilds/:guildId/config/import", requireAdmin(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const user = c.get("user");
    const body = await c.req.json();
    const parsed = GuildConfigSchema.safeParse({ ...body, guildId });
    if (!parsed.success) {
      return c.json({ error: "Invalid import JSON", details: parsed.error.flatten() }, 400);
    }
    const saved = db.saveGuildConfig(parsed.data);
    db.addAuditLog(guildId, user.id, user.username, "config.import");
    bot.applyPresence(guildId);
    getIo()?.to(`guild:${guildId}`).emit("config:updated", saved);
    return c.json({ config: saved });
  });

  // Personal Theme Snapshots
  api.get("/guilds/:guildId/snapshots", requireAdmin(), (c) => {
    const guildId = c.req.param("guildId")!;
    return c.json({ snapshots: db.listSnapshots(guildId) });
  });

  api.post("/guilds/:guildId/snapshots", requireAdmin(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const user = c.get("user");
    const body = (await c.req.json().catch(() => ({}))) as { name?: string };
    const name = (body.name || "").trim().slice(0, 60) || `Snapshot ${new Date().toLocaleDateString()}`;
    const config = db.getGuildConfig(guildId);
    const limits = getPlanLimits(config.plan);
    if (db.listSnapshots(guildId).length >= limits.maxSnapshots) {
      return c.json({ error: `Plan limit reached: max ${limits.maxSnapshots} snapshots.` }, 403);
    }
    const id = `snap_${crypto.randomUUID().slice(0, 10)}`;
    const snapshot = db.createSnapshot(id, guildId, name, config);
    db.addAuditLog(guildId, user.id, user.username, "snapshot.create", { id, name });
    return c.json({ snapshot }, 201);
  });

  api.post("/guilds/:guildId/snapshots/:snapshotId/restore", requireAdmin(), (c) => {
    const guildId = c.req.param("guildId")!;
    const snapshotId = c.req.param("snapshotId")!;
    const user = c.get("user");
    const snap = db.getSnapshot(snapshotId, guildId);
    if (!snap) return c.json({ error: "Snapshot not found." }, 404);
    const saved = db.saveGuildConfig(snap.config);
    bot.applyPresence(guildId);
    db.addAuditLog(guildId, user.id, user.username, "snapshot.restore", {
      id: snapshotId,
      name: snap.name,
    });
    getIo()?.to(`guild:${guildId}`).emit("config:updated", saved);
    return c.json({ ok: true, config: saved });
  });

  api.delete("/guilds/:guildId/snapshots/:snapshotId", requireAdmin(), (c) => {
    const guildId = c.req.param("guildId")!;
    const snapshotId = c.req.param("snapshotId")!;
    const user = c.get("user");
    const ok = db.deleteSnapshot(snapshotId, guildId);
    if (!ok) return c.json({ error: "Snapshot not found." }, 404);
    db.addAuditLog(guildId, user.id, user.username, "snapshot.delete", { id: snapshotId });
    return c.json({ ok: true });
  });
}
