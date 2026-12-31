import { Hono } from "hono";
import type { SessionUser } from "../auth.js";
import type { RouteDeps } from "./types.js";
import {
  renderDuoCardPng,
  renderGreetingCardPng,
  renderMemberIdCardPng,
  renderProfileCardPng,
  renderQuoteCardPng,
  renderTwibbonPng,
} from "../../core/phase2-canvas.js";
import { getReadOnlyNotice, parseDurationMs, safeSendMemberDM } from "../../core/phase2-helpers.js";
import { AttachmentBuilder, type TextChannel } from "discord.js";

export function registerWave2BMemberRoutes(
  memberApi: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db, bot } = deps;

  // Get & update own profile
  memberApi.get("/:guildId/profile", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const profile =
      db.p2.getProfile(guildId, user.id) ??
      db.p2.upsertProfile({
        guildId,
        userId: user.id,
        username: user.username,
        displayName: user.username,
        avatarUrl: "",
      });
    return c.json({
      profile,
      duo: db.p2.getUserDuo(guildId, user.id),
      guestbook: db.p2.listGuestbookEntries(guildId, user.id, "guestbook"),
      wishes: db.p2.listGuestbookEntries(guildId, user.id, "wish"),
      capsules: db.p2.listUserCapsules(guildId, user.id),
      nickHistory: db.p2.getNickHistory(guildId, user.id),
      config: cfg.phase2.profiles,
      readOnly: getReadOnlyNotice(cfg, "profiles"),
    });
  });

  memberApi.put("/:guildId/profile", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const ro = getReadOnlyNotice(cfg, "profiles");
    if (ro) return c.json({ error: ro }, 403);
    const body = await c.req.json().catch(() => ({}));
    const profile = db.p2.upsertProfile({
      guildId,
      userId: user.id,
      username: user.username,
      displayName: body.displayName || user.username,
      bio: body.bio,
      introAnswers: body.introAnswers,
      socialLinks: body.socialLinks,
      selectedBadges: Array.isArray(body.selectedBadges) ? body.selectedBadges.map(String) : undefined,
      cardThemeId: body.cardThemeId,
      headerAccent: body.headerAccent,
      customSignature: body.customSignature,
      favoriteSong: body.favoriteSong,
      birthdayMd: body.birthdayMd,
      birthdayOptIn: body.birthdayOptIn,
      guestbookEnabled: body.guestbookEnabled,
      spotlightOptIn: body.spotlightOptIn,
    });
    return c.json({ ok: true, profile });
  });

  memberApi.post("/:guildId/profile/reset", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const profile = db.p2.resetProfileCustomization(guildId, user.id);
    return c.json({ ok: true, profile });
  });

  // Live Canvas PNG Previews (Profile / Intro / ID Card / Twibbon HD / Duo)
  memberApi.get("/:guildId/profile/card.png", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const mode = c.req.query("mode") || "profile";
    const cfg = db.getGuildConfig(guildId);
    const prof = db.p2.getProfile(guildId, user.id);
    const theme = cfg.phase2.profiles.cardThemes.find((t) => t.id === prof?.cardThemeId);

    if (mode === "id") {
      const booster = db.p2.getBoosterRole(guildId, user.id);
      const png = await renderMemberIdCardPng({
        config: cfg,
        displayName: prof?.displayName || user.username,
        username: user.username,
        avatarUrl: prof?.avatarUrl || undefined,
        memberNumber: prof?.memberNumber ?? 1,
        joinedAt: prof?.joinedAt || new Date().toISOString(),
        statusBadge: booster && !booster.graceUntil ? "💎 VIP Booster" : "✨ Official Member",
      });
      return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
    }

    const lvl = db.p3.getLevelUser(guildId, user.id);
    const mp = db.p3.getMusicUserPrefs(guildId, user.id);
    const png = await renderProfileCardPng({
      config: cfg,
      displayName: prof?.displayName || user.username,
      username: user.username,
      avatarUrl: prof?.avatarUrl || undefined,
      memberNumber: prof?.memberNumber ?? 1,
      bio: prof?.bio ?? "",
      introAnswers: prof?.introAnswers ?? {},
      badges: prof?.selectedBadges ?? [],
      headerAccent: mp.accentColor || prof?.headerAccent,
      bannerUrl: mp.bannerUrl,
      radioName: mp.radioName,
      levelSummary: {
        overallLevel: lvl.overallLevel,
        chatLevel: lvl.chatLevel,
        voiceLevel: lvl.voiceLevel,
        dailyStreak: lvl.dailyStreak,
      },
      musicStats: { songsPlayed: mp.songsPlayed, listenMinutes: Math.round(mp.listenSeconds / 60) },
      signature: prof?.customSignature,
      themeBgStart: theme?.background,
      themeBgEnd: theme?.secondary,
      isIntroMode: mode === "intro",
    });
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
  });

  memberApi.get("/:guildId/twibbon/:frameId.png", async (c) => {
    const guildId = c.req.param("guildId");
    const frameId = c.req.param("frameId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const frame = cfg.phase2.profiles.twibbons.find((f) => f.id === frameId) ?? cfg.phase2.profiles.twibbons[0];
    const prof = db.p2.getProfile(guildId, user.id);
    const png = await renderTwibbonPng({
      avatarUrl: prof?.avatarUrl || undefined,
      displayName: prof?.displayName || user.username,
      frameName: frame?.name || `${cfg.brand.serverName} Twibbon`,
      primaryColor: cfg.brand.primaryColor,
      secondaryColor: cfg.brand.secondaryColor,
    });
    db.p2.bumpMetric(guildId, "cards_generated");
    return c.body(new Uint8Array(png), 200, {
      "Content-Type": "image/png",
      "Content-Disposition": `inline; filename="twibbon-${frameId}.png"`,
    });
  });

  // Guestbook & Wish Wall (write, like ❤️, reply, delete)
  memberApi.post("/:guildId/guestbook/:targetUserId", async (c) => {
    const guildId = c.req.param("guildId");
    const targetUserId = c.req.param("targetUserId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const msg = String(body.message || "").trim();
    if (!msg) return c.json({ error: "Pesan tidak boleh kosong." }, 400);
    const entry = db.p2.addGuestbookEntry({
      guildId,
      targetUserId,
      authorId: user.id,
      authorName: user.username,
      message: msg,
      kind: body.kind === "wish" ? "wish" : "guestbook",
    });
    return c.json({ ok: true, entry });
  });

  memberApi.patch("/:guildId/guestbook/:entryId", async (c) => {
    const entryId = c.req.param("entryId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    db.p2.updateGuestbookEntry(entryId, user.id, {
      liked: body.liked,
      ownerReply: body.ownerReply,
    });
    return c.json({ ok: true });
  });

  memberApi.delete("/:guildId/guestbook/:entryId", (c) => {
    const entryId = c.req.param("entryId");
    const user = c.get("user");
    const deleted = db.p2.deleteGuestbookEntry(entryId, user.id);
    return c.json({ ok: deleted });
  });

  // Greeting Card Studio (Direct DM and/or Birthday channel + PNG download)
  memberApi.post("/:guildId/greeting", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const recipientName = String(body.recipientName || "Teman").trim();
    const recipientId = body.recipientId ? String(body.recipientId) : null;
    const message = String(body.message || "").trim();
    if (!message) return c.json({ error: "Pesan ucapan tidak boleh kosong." }, 400);
    const title = String(body.title || "Kartu Ucapan Spesial");
    const sticker = String(body.sticker || "🎂");
    const target = String(body.target || "channel"); // dm | channel | both
    const cfg = db.getGuildConfig(guildId);

    const png = await renderGreetingCardPng({
      title,
      recipientName,
      senderName: user.username,
      message,
      sticker,
      accentColor: cfg.brand.primaryColor,
      serverName: cfg.brand.serverName,
    });
    db.p2.bumpMetric(guildId, "cards_generated");

    if (recipientId) {
      db.p2.addGuestbookEntry({
        guildId,
        targetUserId: recipientId,
        authorId: user.id,
        authorName: user.username,
        message: `${sticker} ${message}`,
        kind: "wish",
      });
    }

    const guild = bot.client.guilds.cache.get(guildId);
    if (guild) {
      if ((target === "dm" || target === "both") && recipientId) {
        await safeSendMemberDM({
          ctx: {
            client: bot.client,
            db,
            env: deps.env,
            eventsBus: deps.eventsBus,
            logger: deps.logger,
            broadcastConfigUpdate: () => {},
            refreshPresence: async () => {},
          },
          guildId,
          userId: recipientId,
          prefKey: "dmBirthday",
          title: `💌 Kartu Ucapan dari ${user.username}`,
          content: `💌 Kartu ucapan spesial dari **${user.username}**: ${message}`,
          payload: {
            content: `💌 Kartu ucapan spesial dari **${user.username}**!`,
            files: [new AttachmentBuilder(png, { name: "greeting-card.png" })],
          },
        });
      }
      if ((target === "channel" || target === "both") && cfg.phase2.profiles.birthdayChannelId) {
        const ch = guild.channels.cache.get(cfg.phase2.profiles.birthdayChannelId) as TextChannel | undefined;
        if (ch?.isTextBased()) {
          await ch
            .send({
              content: `${stikerSafe(sticker)} Ucapan untuk **${recipientName}** dari **${user.username}**!`,
              files: [new AttachmentBuilder(png, { name: "greeting-card.png" })],
            })
            .catch(() => null);
        }
      }
    }

    return c.json({ ok: true, imageDataUrl: `data:image/png;base64,${png.toString("base64")}` });
  });

  // Booster Studio
  memberApi.get("/:guildId/booster", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    return c.json({
      booster: db.p2.getBoosterRole(guildId, user.id),
      config: cfg.phase2.booster,
      readOnly: getReadOnlyNotice(cfg, "booster"),
    });
  });

  memberApi.put("/:guildId/booster", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const updated = db.p2.upsertBoosterRole({
      guildId,
      userId: user.id,
      username: user.username,
      roleName: body.roleName,
      colorPrimary: body.colorPrimary,
      colorSecondary: body.colorSecondary,
      iconUrl: body.iconUrl,
      autoReactEmoji: body.autoReactEmoji,
      sharedUserIds: Array.isArray(body.sharedUserIds) ? body.sharedUserIds.map(String) : undefined,
    });
    return c.json({ ok: true, booster: updated });
  });

  // Time Capsules
  memberApi.post("/:guildId/capsules", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const message = String(body.message || "").trim();
    if (!message) return c.json({ error: "Pesan kapsul tidak boleh kosong." }, 400);
    const durMs = parseDurationMs(String(body.duration || "30d")) ?? 30 * 86400_000;
    const deliverAt = new Date(Date.now() + durMs).toISOString();
    const capsule = db.p2.createTimeCapsule(guildId, user.id, user.username, message, deliverAt);
    return c.json({ ok: true, capsule });
  });

  // Quotes gallery & generator
  memberApi.post("/:guildId/quotes", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const content = String(body.content || "").trim();
    if (!content) return c.json({ error: "Isi kutipan wajib diisi." }, 400);
    const authorName = String(body.authorName || user.username);
    const quote = db.p2.createQuote({
      guildId,
      authorId: String(body.authorId || user.id),
      authorName,
      content,
      quotedById: user.id,
      quotedByName: user.username,
    });
    const cfg = db.getGuildConfig(guildId);
    const png = await renderQuoteCardPng({
      authorName,
      quote: content,
      serverName: cfg.brand.serverName,
      primaryColor: cfg.brand.primaryColor,
    });
    return c.json({ ok: true, quote, imageDataUrl: `data:image/png;base64,${png.toString("base64")}` });
  });

  // Bestie / Duo card PNG
  memberApi.get("/:guildId/duo/card.png", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const duo = db.p2.getUserDuo(guildId, user.id);
    if (!duo) return c.json({ error: "Belum ada Bestie/Duo." }, 404);
    const cfg = db.getGuildConfig(guildId);
    const png = await renderDuoCardPng({
      serverName: cfg.brand.serverName,
      userAName: duo.userAName,
      userBName: duo.userBName,
      caption: duo.caption,
      sinceDate: duo.createdAt,
    });
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
  });
}

function stikerSafe(s: string): string {
  return s.slice(0, 8) || "🎂";
}
