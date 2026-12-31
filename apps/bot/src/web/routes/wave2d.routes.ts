import { Hono } from "hono";
import { ChannelType, EmbedBuilder, type TextChannel } from "discord.js";
import type { SessionUser } from "../auth.js";
import type { RouteDeps } from "./types.js";
import { safeSendMemberDM } from "../../core/phase2-helpers.js";

export function registerWave2DAdminRoutes(
  api: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db, bot } = deps;

  // Unified Admin Inbox (Drafts + Pending Community Items)
  api.get("/guilds/:guildId/inbox", (c) => {
    const guildId = c.req.param("guildId");
    return c.json({
      drafts: db.p2.listInboxDrafts(guildId),
      pendingMemories: db.p2.listMemories(guildId, { status: "pending" }),
      pendingLore: db.p2.listLoreTerms(guildId, "pending"),
      pendingWishlist: db.p2.listWishlistItems(guildId).filter((w) => w.status === "pending"),
      pendingShoutouts: db.p2.listShoutouts(guildId, { status: "pending" }),
    });
  });

  // Create new customizable announcement draft (Spotlight, Digest, Milestone, Throwback, Seasonal, etc.)
  api.post("/guilds/:guildId/inbox/drafts", async (c) => {
    const guildId = c.req.param("guildId");
    const body = await c.req.json().catch(() => ({}));
    const draft = db.p2.createInboxDraft({
      guildId,
      kind: String(body.kind || "custom"),
      title: String(body.title || "Pengumuman Baru"),
      summary: String(body.summary || ""),
      payload: typeof body.payload === "object" && body.payload ? body.payload : {},
      status: "pending",
    });
    return c.json({ ok: true, draft });
  });

  // Test Preview draft to Admin DM or Private Channel
  api.post("/guilds/:guildId/inbox/drafts/:id/preview", async (c) => {
    const guildId = c.req.param("guildId");
    const id = c.req.param("id");
    const user = c.get("user");
    const draft = db.p2.getInboxDraft(id);
    if (!draft || draft.guildId !== guildId) return c.json({ error: "Draft tidak ditemukan" }, 404);

    const cfg = db.getGuildConfig(guildId);
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) {
      return c.json({ ok: true, demoMode: true, previewText: `[TEST PREVIEW] ${draft.title}\n${draft.summary}` });
    }
    const embed = new EmbedBuilder()
      .setColor(0x7c83fd)
      .setTitle(`[PREVIEW] ${draft.title}`)
      .setDescription(String(draft.payload.body || draft.summary || "—"))
      .setFooter({ text: `Test Preview · ${cfg.brand.serverName}` });

    const body = await c.req.json().catch(() => ({}));
    if (body.channelId) {
      const ch = guild.channels.cache.get(String(body.channelId)) as TextChannel | undefined;
      if (ch?.isTextBased()) {
        await ch.send({ embeds: [embed] });
        return c.json({ ok: true, sentTo: `channel:${ch.id}` });
      }
    }
    const res = await safeSendMemberDM({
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
      userId: user.id,
      title: `[PREVIEW] ${draft.title}`,
      content: String(draft.payload.body || draft.summary || ""),
      payload: { embeds: [embed] },
    });
    return c.json({ ok: true, sentTo: res });
  });

  // Publish draft to Discord channel & mark published (archived in /kabar & Public News Archive)
  api.post("/guilds/:guildId/inbox/drafts/:id/publish", async (c) => {
    const guildId = c.req.param("guildId");
    const id = c.req.param("id");
    const draft = db.p2.getInboxDraft(id);
    if (!draft || draft.guildId !== guildId) return c.json({ error: "Draft tidak ditemukan" }, 404);
    const body = await c.req.json().catch(() => ({}));
    const channelIds: string[] = Array.isArray(body.channelIds)
      ? body.channelIds.map(String).filter(Boolean)
      : body.channelId
        ? [String(body.channelId)]
        : [];

    const guild = bot.client.guilds.cache.get(guildId);
    let deliveredChannels = 0;
    if (guild && channelIds.length > 0) {
      const embed = new EmbedBuilder()
        .setColor(0x7c83fd)
        .setTitle(String(body.title || draft.title))
        .setDescription(String(body.body || draft.payload.body || draft.summary || "—"))
        .setTimestamp();
      for (const chId of channelIds) {
        const ch = guild.channels.cache.get(chId) as TextChannel | undefined;
        if (ch?.isTextBased()) {
          await ch.send({ embeds: [embed] }).catch(() => null);
          deliveredChannels++;
        }
      }
    }
    db.p2.updateInboxDraftStatus(id, guildId, "published");
    return c.json({ ok: true, deliveredChannels, demoMode: !guild });
  });

  // Bulk Approve selected items (drafts, memories, lore, wishlist)
  api.post("/guilds/:guildId/inbox/bulk-approve", async (c) => {
    const guildId = c.req.param("guildId");
    const body = await c.req.json().catch(() => ({}));
    const items: Array<{ kind: string; id: string }> = Array.isArray(body.items) ? body.items : [];
    let approved = 0;
    for (const item of items) {
      if (item.kind === "draft") {
        db.p2.updateInboxDraftStatus(item.id, guildId, "approved");
        approved++;
      } else if (item.kind === "memory") {
        db.p2.updateMemoryStatus(item.id, guildId, "approved");
        approved++;
      } else if (item.kind === "lore") {
        db.p2.updateLoreStatus(item.id, guildId, "approved");
        approved++;
      } else if (item.kind === "wishlist") {
        db.p2.updateWishlistStatus(item.id, guildId, "approved");
        approved++;
      }
    }
    return c.json({ ok: true, approved });
  });

  // Manual Multi-Channel Broadcast (also archived to /kabar & Public News Archive)
  api.post("/guilds/:guildId/broadcast", async (c) => {
    const guildId = c.req.param("guildId");
    const body = await c.req.json().catch(() => ({}));
    const title = String(body.title || "").trim();
    const content = String(body.content || "").trim();
    const channelIds: string[] = Array.isArray(body.channelIds) ? body.channelIds.map(String).filter(Boolean) : [];
    if (!title || !content) return c.json({ error: "Judul dan isi broadcast wajib diisi." }, 400);

    const draft = db.p2.createInboxDraft({
      guildId,
      kind: "broadcast",
      title,
      summary: content.slice(0, 240),
      payload: { body: content, channelIds },
      status: "published",
    });

    const guild = bot.client.guilds.cache.get(guildId);
    let sent = 0;
    if (guild) {
      const embed = new EmbedBuilder().setColor(0x7c83fd).setTitle(`📣 ${title}`).setDescription(content).setTimestamp();
      for (const chId of channelIds) {
        const ch = guild.channels.cache.get(chId) as TextChannel | undefined;
        if (ch?.isTextBased()) {
          await ch.send({ embeds: [embed] }).catch(() => null);
          sent++;
        }
      }
    }
    return c.json({ ok: true, draft, sent, demoMode: !guild });
  });

  // 🩺 Health Check: detect missing/deleted roles, channels, and broken mentions
  api.get("/guilds/:guildId/health-check", (c) => {
    const guildId = c.req.param("guildId");
    const cfg = db.getGuildConfig(guildId);
    const guild = bot.client.guilds.cache.get(guildId);
    const issues: Array<{ area: string; severity: "warn" | "error"; message: string; fixAction?: string }> = [];

    if (!guild) {
      return c.json({
        online: false,
        score: 100,
        issues: [{ area: "Mode Studio", severity: "warn", message: "Bot berjalan di Studio-Only Demo Mode (belum terhubung ke server Discord live)." }],
      });
    }

    // Check Role Hub role IDs
    for (const grp of cfg.phase2.rolehub.groups) {
      for (const item of grp.items) {
        if (item.roleId && !guild.roles.cache.has(item.roleId)) {
          issues.push({ area: "Role Hub", severity: "error", message: `Role "${item.label}" (${item.roleId}) sudah terhapus di Discord.` });
        }
      }
    }

    // Check key channels
    const channelChecks: Array<[string, string, string]> = [
      ["Intro Channel", cfg.phase2.profiles.introChannelId, "intro"],
      ["Birthday Channel", cfg.phase2.profiles.birthdayChannelId, "ulang-tahun"],
      ["Showcase Channel", cfg.phase2.community.showcaseChannelId, "showcase"],
      ["Playlist Channel", cfg.phase2.community.playlistChannelId, "playlist"],
    ];
    for (const [label, chId, suggestedName] of channelChecks) {
      if (!chId) {
        issues.push({
          area: label,
          severity: "warn",
          message: `${label} belum dipilih.`,
          fixAction: suggestedName,
        });
      } else if (!guild.channels.cache.has(chId)) {
        issues.push({
          area: label,
          severity: "error",
          message: `${label} (${chId}) tidak ditemukan atau sudah terhapus.`,
          fixAction: suggestedName,
        });
      }
    }

    const score = Math.max(0, 100 - issues.filter((i) => i.severity === "error").length * 15 - issues.filter((i) => i.severity === "warn").length * 5);
    return c.json({ online: true, score, issues });
  });

  // ➕ Auto-Create Missing Channel
  api.post("/guilds/:guildId/auto-create-channel", async (c) => {
    const guildId = c.req.param("guildId");
    const body = await c.req.json().catch(() => ({}));
    const name = String(body.name || "merra-channel").toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 40);
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) return c.json({ error: "Butuh koneksi bot Discord live untuk membuat channel otomatis." }, 400);
    const ch = await guild.channels.create({ name, type: ChannelType.GuildText, reason: "Merra Studio Auto-Create Channel" });
    return c.json({ ok: true, channel: { id: ch.id, name: ch.name } });
  });

  // 🧪 Uji Kirim DM ke Saya
  api.post("/guilds/:guildId/test-dm", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) {
      return c.json({ ok: true, status: "demo", message: "Studio-Only Demo Mode: simulasi DM berhasil!" });
    }
    const res = await safeSendMemberDM({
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
      userId: user.id,
      title: "🧪 Uji Kirim DM — Project Merra",
      content: `Halo ${user.username}! Koneksi DM dari bot **Project Merra** untuk server **${guild.name}** berfungsi dengan lancar ✅`,
    });
    return c.json({ ok: res === "dm", status: res });
  });

  // Engagement Snapshot & Guide Markdown Export
  api.get("/guilds/:guildId/engagement-snapshot", (c) => {
    const guildId = c.req.param("guildId");
    const tickets = db.p2.listTickets(guildId);
    const rated = tickets.filter((t) => typeof t.rating === "number");
    const avgRating = rated.length > 0 ? Number((rated.reduce((a, b) => a + (b.rating ?? 0), 0) / rated.length).toFixed(2)) : null;
    const cfg = db.getGuildConfig(guildId);
    return c.json({
      profiles: db.p2.listProfiles(guildId, 500).length,
      ticketsTotal: tickets.length,
      ticketsOpen: tickets.filter((t) => t.status !== "closed").length,
      avgTicketRating: avgRating,
      memoriesApproved: db.p2.listMemories(guildId, { status: "approved", limit: 500 }).length,
      playlistTracks: db.p2.listPlaylistTracks(guildId, 500).length,
      showcasePosts: db.p2.listShowcasePosts(guildId, undefined, 500).length,
      pulse: db.p2.getPulseSummary(guildId, cfg.phase2.announcements.pulseCheck.id),
      publicMetrics: db.p2.getPublicMetrics(guildId),
    });
  });

  api.get("/guilds/:guildId/guide-markdown", (c) => {
    const guildId = c.req.param("guildId");
    const cfg = db.getGuildConfig(guildId);
    const lines = [
      `# 📖 Panduan & Aturan — ${cfg.brand.serverName}`,
      "",
      "## 📌 Aturan Santai",
      ...cfg.phase2.guide.rules.map((r) => `${r.number}. **${r.title}** — ${r.shortSummary}\n   > ${r.detailText}`),
      "",
      "## ❓ Topik & FAQ",
      ...cfg.phase2.guide.topics.map((t) => `### ${t.emoji} ${t.title}\n${t.pages.join("\n\n")}`),
    ];
    return c.text(lines.join("\n"));
  });
}
