import { SAMPLE_VARIABLES } from "@merra/shared";
import { buildMessagePayload } from "../../core/message-renderer.js";
import { rateLimit } from "../security.js";
import type { AppHono, RouteDeps } from "./types.js";

export function registerWebhookRoutes(app: AppHono, deps: RouteDeps): void {
  const { env, db, bot, eventsBus } = deps;
  const webhookLimiter = rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "webhook" });

  app.post("/api/webhooks/:guildId/:token", webhookLimiter, async (c) => {
    const guildId = c.req.param("guildId");
    const token = c.req.param("token");
    const config = db.getGuildConfig(guildId);
    const hook = (config.webhooks ?? []).find((w) => w.token === token && w.enabled);
    if (!hook) return c.json({ error: "Invalid or disabled webhook." }, 404);
    if (!bot.isOnline) return c.json({ error: "Bot is offline." }, 503);

    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) return c.json({ error: "Guild not found." }, 404);
    const channel = await guild.channels.fetch(hook.channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !("send" in channel)) {
      return c.json({ error: "Webhook target channel is invalid." }, 400);
    }

    const template = config.templates[hook.templateId];
    if (!template) return c.json({ error: "Webhook template not found." }, 404);

    const rawBody = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const payloadVars: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawBody)) {
      if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
        payloadVars[k] = String(v);
      }
    }

    const now = new Date();
    const payload = await buildMessagePayload({
      template,
      config,
      variables: {
        ...SAMPLE_VARIABLES,
        server_name: config.brand.serverName || guild.name,
        member_count: String(guild.memberCount),
        date: now.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
        time: now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
        ...payloadVars,
      },
      uploadsDir: env.uploadsDir,
      getAsset: (id) => db.getAsset(id),
    });

    const sent = await channel.send(payload);
    eventsBus.emit(
      guildId,
      "success",
      "Webhook",
      `Incoming webhook "${hook.name}" sent to #${channel.id}`
    );
    return c.json({ ok: true, messageId: sent.id });
  });
}
