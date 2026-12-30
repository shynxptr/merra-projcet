import { ChannelType } from "discord.js";
import { SAMPLE_VARIABLES } from "@merra/shared";
import { buildMessagePayload } from "../../core/message-renderer.js";
import { requireAdmin, requireStaff } from "../auth.js";
import type { AppHono, RouteDeps } from "./types.js";

export function registerPanelRoutes(api: AppHono, deps: RouteDeps): void {
  const { env, db, bot, eventsBus, getIo } = deps;

  api.post("/guilds/:guildId/templates/:templateId/send", requireStaff(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const templateId = c.req.param("templateId")!;
    const user = c.get("user");
    const body = (await c.req.json()) as {
      channelId?: string;
      editMessageId?: string;
      threadName?: string;
      appliedTags?: string[];
      sendToDm?: boolean;
      webhookPersona?: { name?: string; avatarAssetId?: string };
    };

    if (!bot.isOnline) {
      return c.json(
        { error: "Bot is not connected to Discord yet (set DISCORD_TOKEN in .env)." },
        400
      );
    }

    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) return c.json({ error: "Guild not found." }, 404);

    const config = db.getGuildConfig(guildId, guild.name);
    const template = config.templates[templateId];
    if (!template) return c.json({ error: "Template not found." }, 404);

    const payload = await buildMessagePayload({
      template,
      config,
      variables: {
        ...SAMPLE_VARIABLES,
        server_name: config.brand.serverName || guild.name,
        member_count: String(guild.memberCount),
      },
      uploadsDir: env.uploadsDir,
      getAsset: (id) => db.getAsset(id),
    });

    if (body.sendToDm) {
      const targetUserId = user.id !== "dev-owner" ? user.id : env.ownerIds[0];
      if (!targetUserId) {
        return c.json(
          { error: "Sign in with Discord OAuth2 or set OWNER_IDS in .env to send DM previews." },
          400
        );
      }
      const targetUser = await bot.client.users.fetch(targetUserId).catch(() => null);
      if (!targetUser) return c.json({ error: "Could not find your Discord user for DM." }, 404);
      const sent = await targetUser.send(payload);
      eventsBus.emit(guildId, "info", "Panel", `Sent private DM preview of "${template.name}"`);
      return c.json({ ok: true, channelId: "DM", messageId: sent.id });
    }

    if (!body.channelId) {
      return c.json({ error: "channelId is required." }, 400);
    }

    const channel = await guild.channels.fetch(body.channelId).catch(() => null);
    if (!channel) return c.json({ error: "Target channel not found." }, 400);

    if (channel.type === ChannelType.GuildForum) {
      const thread = await channel.threads.create({
        name: (body.threadName || template.name).slice(0, 100),
        appliedTags: body.appliedTags?.slice(0, 5),
        message: payload as any,
      });
      const starter = await thread.fetchStarterMessage().catch(() => null);
      const messageId = starter?.id ?? thread.id;
      config.panels[templateId] = {
        id: templateId,
        moduleId: template.moduleId,
        templateId,
        channelId: thread.id,
        messageId,
        updatedAt: new Date().toISOString(),
      };
      db.saveGuildConfig(config);
      db.addAuditLog(guildId, user.id, user.username, "panel.forum_post", {
        templateId,
        forumId: channel.id,
        threadId: thread.id,
      });
      eventsBus.emit(
        guildId,
        "success",
        "Forum",
        `Created forum post "${thread.name}" in #${channel.name}`
      );
      return c.json({ ok: true, channelId: thread.id, messageId });
    }

    if (!channel.isTextBased() || !("send" in channel)) {
      return c.json({ error: "Target channel is not a valid text or forum channel." }, 400);
    }

    if (body.webhookPersona?.name && "fetchWebhooks" in channel) {
      const hooks = await channel.fetchWebhooks();
      let wh = hooks.find((w) => w.owner?.id === bot.client.user?.id && w.name === "Merra Persona");
      if (!wh) {
        wh = await channel.createWebhook({ name: "Merra Persona" });
      }
      const avatarAsset = body.webhookPersona.avatarAssetId
        ? db.getAsset(body.webhookPersona.avatarAssetId)
        : null;
      const avatarURL = avatarAsset ? `${env.publicUrl}${avatarAsset.url}` : undefined;
      const sent = await wh.send({
        ...(payload as any),
        username: body.webhookPersona.name.slice(0, 80),
        avatarURL,
      });
      eventsBus.emit(
        guildId,
        "success",
        "Persona",
        `Sent "${template.name}" as "${body.webhookPersona.name}" in #${channel.id}`
      );
      return c.json({ ok: true, channelId: channel.id, messageId: sent.id });
    }

    let messageId: string;
    if (body.editMessageId) {
      const existing = await channel.messages.fetch(body.editMessageId).catch(() => null);
      if (existing) {
        await existing.edit(payload as any);
        messageId = existing.id;
      } else {
        const sent = await channel.send(payload);
        messageId = sent.id;
      }
    } else {
      const sent = await channel.send(payload);
      messageId = sent.id;
    }

    config.panels[templateId] = {
      id: templateId,
      moduleId: template.moduleId,
      templateId,
      channelId: channel.id,
      messageId,
      updatedAt: new Date().toISOString(),
    };
    db.saveGuildConfig(config);
    db.addAuditLog(guildId, user.id, user.username, "panel.sync", {
      templateId,
      channelId: channel.id,
      messageId,
    });
    eventsBus.emit(guildId, "success", "Panel", `Synced "${template.name}" to #${channel.id}`);

    return c.json({ ok: true, channelId: channel.id, messageId });
  });

  api.delete("/guilds/:guildId/panels/:panelId", requireAdmin(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const panelId = c.req.param("panelId")!;
    const user = c.get("user");
    const config = db.getGuildConfig(guildId);
    const mounted = config.panels[panelId];
    if (!mounted) return c.json({ error: "Mounted panel not found." }, 404);

    if (bot.isOnline) {
      const guild = bot.client.guilds.cache.get(guildId);
      const channel = await guild?.channels.fetch(mounted.channelId).catch(() => null);
      if (channel && channel.isTextBased()) {
        const msg = await channel.messages.fetch(mounted.messageId).catch(() => null);
        if (msg) await msg.delete().catch(() => {});
      }
    }

    delete config.panels[panelId];
    const saved = db.saveGuildConfig(config);
    db.addAuditLog(guildId, user.id, user.username, "panel.delete", { panelId });
    getIo()?.to(`guild:${guildId}`).emit("config:updated", saved);
    return c.json({ ok: true, config: saved });
  });

  api.post("/guilds/:guildId/modules/welcome/test", requireAdmin(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const user = c.get("user");
    if (!bot.isOnline) {
      return c.json({ error: "Bot is offline — set DISCORD_TOKEN in .env to send live tests." }, 400);
    }
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) return c.json({ error: "Guild not found." }, 404);

    const config = db.getGuildConfig(guildId, guild.name);
    const body = (await c.req.json().catch(() => ({}))) as { channelId?: string };
    const channelId = body.channelId || config.modules["welcome"]?.channelIds?.welcome;
    if (!channelId) {
      return c.json({ error: "Select a Welcome Channel in Routing first." }, 400);
    }

    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !("send" in channel)) {
      return c.json({ error: "Welcome channel is invalid or not text-based." }, 400);
    }

    const template = config.templates["welcome.join"];
    if (!template) return c.json({ error: "Welcome template not found." }, 404);

    const now = new Date();
    const payload = await buildMessagePayload({
      template,
      config,
      variables: {
        ...SAMPLE_VARIABLES,
        user: user.id !== "dev-owner" ? `<@${user.id}>` : "@merra_test",
        username: user.username,
        display_name: user.globalName || user.username,
        server_name: config.brand.serverName || guild.name,
        member_count: String(guild.memberCount),
        boost_count: String(guild.premiumSubscriptionCount ?? 0),
        boost_level: String(guild.premiumTier),
        date: now.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
        time: now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
      },
      avatarUrl: user.avatarUrl,
      uploadsDir: env.uploadsDir,
      getAsset: (id) => db.getAsset(id),
    });

    const sent = await channel.send(payload);
    db.addAuditLog(guildId, user.id, user.username, "welcome.test", {
      channelId,
      messageId: sent.id,
    });
    return c.json({ ok: true, channelId: channel.id, messageId: sent.id });
  });
}
