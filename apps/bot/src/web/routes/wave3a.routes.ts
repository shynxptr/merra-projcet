import { Hono } from "hono";
import type { SessionUser } from "../auth.js";
import type { RouteDeps } from "./types.js";
import { buildTempVoiceInterfacePayload } from "../../modules/tempvoice/index.js";
import type { TextChannel, VoiceChannel } from "discord.js";

export function registerWave3AAdminRoutes(
  api: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db, bot } = deps;

  api.get("/guilds/:guildId/tempvoice", (c) => {
    const guildId = c.req.param("guildId");
    const cfg = db.getGuildConfig(guildId);
    return c.json({
      config: cfg.phase3.tempvoice,
      activeRooms: db.p3.listTempVoices(guildId),
    });
  });

  api.post("/guilds/:guildId/tempvoice/send-panel", async (c) => {
    const guildId = c.req.param("guildId");
    const body = await c.req.json().catch(() => ({}));
    const channelId = String(body.channelId || "");
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild || !channelId) return c.json({ ok: true, demoMode: !guild });
    const ch = guild.channels.cache.get(channelId) as TextChannel | undefined;
    if (!ch?.isTextBased()) return c.json({ error: "Channel teks tidak ditemukan." }, 404);
    const cfg = db.getGuildConfig(guildId);
    await ch.send(buildTempVoiceInterfacePayload(cfg));
    return c.json({ ok: true });
  });
}

export function registerWave3AMemberRoutes(
  memberApi: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db, bot } = deps;

  // Member's active TempVoice room quick control from Portal
  memberApi.get("/:guildId/tempvoice/my-room", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const room = db.p3.listTempVoices(guildId).find((r) => r.ownerId === user.id) ?? null;
    return c.json({ room });
  });

  memberApi.patch("/:guildId/tempvoice/my-room", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const room = db.p3.listTempVoices(guildId).find((r) => r.ownerId === user.id);
    if (!room) return c.json({ error: "Kamu sedang tidak memiliki room TempVoice aktif." }, 404);
    const body = await c.req.json().catch(() => ({}));
    const guild = bot.client.guilds.cache.get(guildId);
    const vc = guild?.channels.cache.get(room.channelId) as VoiceChannel | undefined;
    if (vc) {
      if (typeof body.name === "string" && body.name.trim()) await vc.setName(body.name.trim().slice(0, 80)).catch(() => null);
      if (typeof body.userLimit === "number") await vc.setUserLimit(Math.min(99, Math.max(0, body.userLimit))).catch(() => null);
      if (typeof body.locked === "boolean") {
        await vc.permissionOverwrites.edit(guild!.roles.everyone, { Connect: body.locked ? false : null }).catch(() => null);
      }
    }
    const updated = db.p3.upsertTempVoice({
      ...room,
      locked: typeof body.locked === "boolean" ? body.locked : room.locked,
    });
    return c.json({ ok: true, room: updated });
  });
}
