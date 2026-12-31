import { Hono } from "hono";
import type { SessionUser } from "../auth.js";
import type { RouteDeps } from "./types.js";
import { renderRankCardPng } from "../../core/phase3-canvas.js";
import { resolveGuildIdBySlugOrId } from "./public.routes.js";

function parseHexColor(hex: string): number {
  return Number.parseInt(hex.replace("#", ""), 16) || 0x7c83fd;
}

export function registerWave3BMemberRoutes(
  memberApi: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db, bot } = deps;

  // Member 3-Track Leveling, Streaks & Role Shop Custom Role Studio (exact parity with Booster Studio!)
  memberApi.get("/:guildId/leveling", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const stats = db.p3.getLevelUser(guildId, user.id);
    const lb = db.p3.listLeaderboard(guildId, "overall", 200);
    const rank = lb.find((x) => x.userId === user.id)?.rank ?? lb.length + 1;
    return c.json({
      stats,
      rank,
      voicePairs: db.p3.listVoicePairStreaks(guildId, user.id, 10),
      customRole: db.p3.getRoleShopCustomRole(guildId, user.id),
      packages: cfg.phase3.leveling.shopPackages,
      maxStackDays: cfg.phase3.leveling.maxStackDays,
    });
  });

  memberApi.get("/:guildId/leveling/rank.png", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const stats = db.p3.getLevelUser(guildId, user.id);
    const lb = db.p3.listLeaderboard(guildId, "overall", 200);
    const rank = lb.find((x) => x.userId === user.id)?.rank ?? lb.length + 1;
    const mp = db.p3.getMusicUserPrefs(guildId, user.id);
    const png = await renderRankCardPng({
      username: stats.username || user.username,
      rank,
      overallLevel: stats.overallLevel,
      chatLevel: stats.chatLevel,
      chatXp: stats.chatProgress.currentXp,
      chatNeeded: stats.chatProgress.neededXp,
      voiceLevel: stats.voiceLevel,
      voiceXp: stats.voiceProgress.currentXp,
      voiceNeeded: stats.voiceProgress.neededXp,
      dailyStreak: stats.dailyStreak,
      levelPoints: stats.levelPoints,
      accentColor: mp.accentColor || cfg.brand.primaryColor,
      serverName: cfg.brand.serverName,
    });
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
  });

  // Buy or Extend Custom Role from Member Portal Web Panel
  memberApi.post("/:guildId/roleshop/buy", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const cfg = db.getGuildConfig(guildId);
    const lCfg = cfg.phase3.leveling;
    const pkg = lCfg.shopPackages.find((p) => p.id === body.packageId) ?? lCfg.shopPackages[0];
    if (!pkg) return c.json({ error: "Paket tidak ditemukan." }, 404);

    const debit = db.p3.adjustLevelPoints(guildId, user.id, -pkg.costPoints, user.username);
    if (!debit.ok) return c.json({ error: `Poin tidak cukup (butuh ${pkg.costPoints}, saldo ${debit.balance}).` }, 400);

    const cur = db.p3.getRoleShopCustomRole(guildId, user.id);
    const baseMs = cur?.active && new Date(cur.expiresAt).getTime() > Date.now() ? new Date(cur.expiresAt).getTime() : Date.now();
    const maxMs = Date.now() + lCfg.maxStackDays * 86400_000;
    const expiresAt = new Date(Math.min(maxMs, baseMs + pkg.days * 86400_000)).toISOString();

    const roleName = String(body.roleName || cur?.roleName || `${user.username}'s Role`).slice(0, 50);
    const colorPrimary = String(body.colorPrimary || cur?.colorPrimary || "#7C83FD");
    const colorSecondary = body.colorSecondary ? String(body.colorSecondary) : (cur?.colorSecondary ?? null);
    const iconUrl = body.iconUrl ? String(body.iconUrl) : (cur?.iconUrl ?? null);

    let roleId = cur?.roleId ?? null;
    const guild = bot.client.guilds.cache.get(guildId);
    if (guild) {
      let roleObj = roleId ? guild.roles.cache.get(roleId) : null;
      if (!roleObj) {
        roleObj = await guild.roles.create({ name: roleName, color: parseHexColor(colorPrimary), reason: "Merra Portal Role Shop" }).catch(() => null);
        roleId = roleObj?.id ?? null;
      } else {
        await roleObj.edit({ name: roleName, color: parseHexColor(colorPrimary) }).catch(() => null);
      }
      const member = await guild.members.fetch(user.id).catch(() => null);
      if (roleId && member && !member.roles.cache.has(roleId)) await member.roles.add(roleId).catch(() => null);
    }

    const customRole = db.p3.upsertRoleShopCustomRole({
      guildId,
      userId: user.id,
      username: user.username,
      roleId,
      roleName,
      colorPrimary,
      colorSecondary,
      iconUrl,
      expiresAt,
      active: true,
    });
    return c.json({ ok: true, balance: debit.balance, customRole });
  });

  // Edit active Role Shop Custom Role from Member Portal (same UX as Booster Studio!)
  memberApi.put("/:guildId/roleshop/edit", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cur = db.p3.getRoleShopCustomRole(guildId, user.id);
    if (!cur || !cur.active) return c.json({ error: "Kamu belum memiliki Custom Role aktif." }, 404);
    const body = await c.req.json().catch(() => ({}));
    const roleName = String(body.roleName || cur.roleName).slice(0, 50);
    const colorPrimary = String(body.colorPrimary || cur.colorPrimary);
    const colorSecondary = body.colorSecondary !== undefined ? body.colorSecondary : cur.colorSecondary;
    const iconUrl = body.iconUrl !== undefined ? body.iconUrl : cur.iconUrl;

    const guild = bot.client.guilds.cache.get(guildId);
    if (guild && cur.roleId) {
      const roleObj = guild.roles.cache.get(cur.roleId);
      if (roleObj) await roleObj.edit({ name: roleName, color: parseHexColor(colorPrimary) }).catch(() => null);
    }
    const updated = db.p3.upsertRoleShopCustomRole({ ...cur, roleName, colorPrimary, colorSecondary, iconUrl });
    return c.json({ ok: true, customRole: updated });
  });

  // Transfer Level Points from Member Portal
  memberApi.post("/:guildId/leveling/transfer", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const toUserId = String(body.toUserId || "").trim();
    const toName = String(body.toName || toUserId);
    const amount = Number(body.amount || 0);
    if (!toUserId) return c.json({ error: "ID penerima wajib diisi." }, 400);
    const res = db.p3.transferLevelPoints(guildId, user.id, user.username, toUserId, toName, amount);
    if (!res.ok) return c.json({ error: res.error }, 400);
    return c.json(res);
  });
}

export function registerWave3BPublicRoutes(
  pub: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db } = deps;

  pub.get("/:guildOrSlug/leaderboard", (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("guildOrSlug"));
    const track = (c.req.query("track") || "overall") as "overall" | "chat" | "voice" | "streak";
    return c.json({
      leaderboard: db.p3.listLeaderboard(guildId, track, 25),
      voicePairs: db.p3.listVoicePairStreaks(guildId, undefined, 10),
    });
  });
}
