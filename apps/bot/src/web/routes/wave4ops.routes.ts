import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "discord.js";
import type { AppHono, RouteDeps } from "./types.js";
import { buildV2Card } from "../../core/v2-ui.js";
import { buildStaffHubPayload } from "../../modules/stafftrack/index.js";
import { buildOprecPanelPayload } from "../../modules/recruitment/index.js";
import { buildPartnerHubPayload, buildPartnerPublicPost } from "../../modules/partnership/index.js";

export function registerWave4OpsAdminRoutes(api: AppHono, deps: RouteDeps): void {
  const { db, bot } = deps;

  // ===================== WAVE 4B: STAFF & OPS =====================
  api.get("/guilds/:guildId/ops/staff-summary", (c) => {
    const guildId = c.req.param("guildId");
    const cfg = db.getGuildConfig(guildId);
    const profiles = db.p4ops.listStaffProfiles(guildId);
    const activeLoas = db.p4ops.listLoas(guildId, true);
    const loaUserSet = new Set(activeLoas.map((l) => l.userId));
    const ghostCutoff = Date.now() - cfg.phase4.stafftrack.ghostingAlertDays * 86_400_000;

    const staffRows = profiles.map((p) => {
      const kpi = db.p4ops.getStaffKpiSummary(guildId, p.userId, 7);
      const onLoa = loaUserSet.has(p.userId);
      const lastTs = p.lastActiveAt ? Date.parse(p.lastActiveAt) : 0;
      const isGhosting = !onLoa && !kpi.todayPresent && lastTs > 0 && lastTs < ghostCutoff;
      return { ...p, kpi, onLoa, isGhosting };
    });

    return c.json({
      staff: staffRows,
      loas: db.p4ops.listLoas(guildId, false),
      memos: db.p4ops.listMemos(guildId, 20),
      tasks: db.p4ops.listTasks(guildId, 40),
      kudosLeaders: db.p4ops.listMonthlyKudosLeaders(guildId),
      anonFeedback: db.p4ops.listStaffAnonFeedback(guildId, 40),
      heatmap: db.p4ops.getHeatmap(guildId),
      recentLogs: db.p4ops.listStaffChatLogs(guildId, undefined, 25),
    });
  });

  api.get("/guilds/:guildId/ops/staff-logs/export.csv", (c) => {
    const guildId = c.req.param("guildId");
    const rows = db.p4ops.listStaffChatLogs(guildId, undefined, 500);
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      "ID,DateWIB,UserId,Username,WordCount,Content,MessageURL,CreatedAt",
      ...rows.map((r) =>
        [r.id, r.dateWib, r.userId, esc(r.username), r.wordCount, esc(r.content), esc(r.messageUrl), r.createdAt].join(",")
      ),
    ];
    return c.body(lines.join("\n"), 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="staff-chat-logs-${guildId}.csv"`,
    });
  });

  api.post("/guilds/:guildId/ops/staff-hub/send", async (c) => {
    const guildId = c.req.param("guildId");
    const { channelId } = (await c.req.json()) as { channelId?: string };
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild || !channelId) {
      return c.json({ error: "Bot offline / channel belum dipilih." }, 400);
    }
    const ch = await guild.channels.fetch(channelId).catch(() => null);
    if (!ch || !ch.isTextBased() || !("send" in ch)) return c.json({ error: "Channel tidak ditemukan." }, 404);
    const sent = await ch.send(buildStaffHubPayload(db.getGuildConfig(guildId)));
    return c.json({ ok: true, messageId: sent.id });
  });

  api.post("/guilds/:guildId/ops/tasks", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = (await c.req.json()) as { assigneeId?: string; assigneeName?: string; title?: string; dueAt?: string };
    if (!body.assigneeId?.trim() || !body.title?.trim()) {
      return c.json({ error: "Assignee ID dan judul tugas wajib diisi." }, 400);
    }
    const task = db.p4ops.createTask({
      guildId,
      assigneeId: body.assigneeId.replace(/\D/g, ""),
      assigneeName: body.assigneeName?.trim() || body.assigneeId.trim(),
      creatorName: user.username,
      title: body.title.trim(),
      dueAt: body.dueAt?.trim() || null,
    });
    return c.json({ task }, 201);
  });

  api.patch("/guilds/:guildId/ops/tasks/:id/done", (c) => {
    const guildId = c.req.param("guildId");
    db.p4ops.completeTask(guildId, Number(c.req.param("id")));
    return c.json({ ok: true });
  });

  // ===================== WAVE 4C: OPEN RECRUITMENT =====================
  api.get("/guilds/:guildId/ops/oprec", (c) => {
    const guildId = c.req.param("guildId");
    const status = c.req.query("status") || "all";
    return c.json({ applications: db.p4ops.listOprecApplications(guildId, status) });
  });

  api.post("/guilds/:guildId/ops/oprec/panel/send", async (c) => {
    const guildId = c.req.param("guildId");
    const { channelId } = (await c.req.json()) as { channelId?: string };
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild || !channelId) return c.json({ error: "Bot offline / channel belum dipilih." }, 400);
    const ch = await guild.channels.fetch(channelId).catch(() => null);
    if (!ch || !ch.isTextBased() || !("send" in ch)) return c.json({ error: "Channel tidak ditemukan." }, 404);
    const sent = await ch.send(buildOprecPanelPayload(db.getGuildConfig(guildId)));
    return c.json({ ok: true, messageId: sent.id });
  });

  api.patch("/guilds/:guildId/ops/oprec/:id", async (c) => {
    const guildId = c.req.param("guildId");
    const id = Number(c.req.param("id"));
    const user = c.get("user");
    const body = (await c.req.json()) as {
      status?: "pending" | "interview" | "accepted" | "rejected" | "waitlist";
      note?: string;
    };
    const updated = db.p4ops.updateOprecApplication(guildId, id, {
      status: body.status,
      addNote: body.note?.trim() ? { author: user.username, text: body.note.trim() } : undefined,
    });
    if (!updated) return c.json({ error: "Lamaran tidak ditemukan." }, 404);
    db.addAuditLog(guildId, user.id, user.username, "oprec.update", { id, status: updated.status });
    return c.json({ application: updated });
  });

  // ===================== WAVE 4D: PARTNERSHIP CRM & ANON ASPIRASI =====================
  api.get("/guilds/:guildId/ops/partners", (c) => {
    const guildId = c.req.param("guildId");
    const status = c.req.query("status") || "all";
    return c.json({ partners: db.p4ops.listPartners(guildId, status) });
  });

  api.get("/guilds/:guildId/ops/partners/export.csv", (c) => {
    const guildId = c.req.param("guildId");
    const rows = db.p4ops.listPartners(guildId);
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      "ID,ServerName,PicUserId,PicUsername,InviteLink,InviteStatus,Tags,Status,Strikes,CreatedAt",
      ...rows.map((p) =>
        [
          p.id,
          esc(p.serverName),
          p.picUserId,
          esc(p.picUsername),
          esc(p.inviteLink ?? ""),
          p.inviteStatus,
          esc(p.tags.join("; ")),
          p.status,
          p.strikes,
          p.createdAt,
        ].join(",")
      ),
    ];
    return c.body(lines.join("\n"), 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="partners-${guildId}.csv"`,
    });
  });

  api.post("/guilds/:guildId/ops/partners", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = (await c.req.json()) as {
      serverName?: string;
      picUserId?: string;
      picUsername?: string;
      inviteLink?: string;
      tags?: string[];
      status?: "pending" | "active" | "paused" | "blacklist";
      adText?: string;
      notes?: string;
    };
    if (!body.serverName?.trim() || !body.picUserId?.trim()) {
      return c.json({ error: "Nama server & PIC Discord ID wajib diisi." }, 400);
    }
    const partner = db.p4ops.createPartner({
      guildId,
      serverName: body.serverName.trim(),
      picUserId: body.picUserId.replace(/\D/g, ""),
      picUsername: body.picUsername?.trim() || body.picUserId.trim(),
      inviteLink: body.inviteLink?.trim() || null,
      tags: Array.isArray(body.tags) ? body.tags : [],
      status: body.status ?? "active",
      adText: body.adText ?? "",
      notes: body.notes ?? "",
    });
    db.addAuditLog(guildId, user.id, user.username, "partner.create", { id: partner.id, serverName: partner.serverName });
    return c.json({ partner }, 201);
  });

  api.patch("/guilds/:guildId/ops/partners/:id", async (c) => {
    const guildId = c.req.param("guildId");
    const id = Number(c.req.param("id"));
    const body = (await c.req.json()) as Record<string, unknown>;
    const updated = db.p4ops.updatePartner(guildId, id, body as any);
    if (!updated) return c.json({ error: "Partner tidak ditemukan." }, 404);
    if (body.autoPost === true) {
      const cfg = db.getGuildConfig(guildId);
      const guild = bot.client.guilds.cache.get(guildId);
      const postChId = cfg.phase4.partnership.partnerChannelId;
      if (guild && postChId) {
        const ch = await guild.channels.fetch(postChId).catch(() => null);
        if (ch && ch.isTextBased() && "send" in ch) {
          await ch.send(buildPartnerPublicPost(cfg, updated)).catch(() => {});
        }
      }
    }
    return c.json({ partner: updated });
  });

  api.delete("/guilds/:guildId/ops/partners/:id", (c) => {
    db.p4ops.deletePartner(c.req.param("guildId"), Number(c.req.param("id")));
    return c.json({ ok: true });
  });

  api.post("/guilds/:guildId/ops/partners/:id/check-invite", async (c) => {
    const guildId = c.req.param("guildId");
    const id = Number(c.req.param("id"));
    const p = db.p4ops.getPartner(guildId, id);
    if (!p || !p.inviteLink) return c.json({ error: "Link invite kosong." }, 400);
    let inviteStatus: "valid" | "invalid" = "invalid";
    try {
      const inv = await bot.client.fetchInvite(p.inviteLink);
      if (inv?.code) inviteStatus = "valid";
    } catch {
      inviteStatus = "invalid";
    }
    const updated = db.p4ops.updatePartner(guildId, id, {
      inviteStatus,
      lastCheckedAt: new Date().toISOString(),
    });
    return c.json({ partner: updated });
  });

  api.post("/guilds/:guildId/ops/partners/broadcast", async (c) => {
    const guildId = c.req.param("guildId");
    const { title, message, tag } = (await c.req.json()) as {
      title?: string;
      message?: string;
      tag?: string;
    };
    if (!message?.trim()) return c.json({ error: "Pesan broadcast wajib diisi." }, 400);
    const cfg = db.getGuildConfig(guildId);
    let targets = db.p4ops.listPartners(guildId, "active");
    if (tag?.trim()) {
      const tLower = tag.trim().toLowerCase();
      targets = targets.filter((p) => p.tags.some((x) => x.toLowerCase() === tLower));
    }
    let sent = 0;
    let failed = 0;
    for (const p of targets) {
      try {
        const u = await bot.client.users.fetch(p.picUserId);
        await u.send(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Partner Broadcast`,
            title: title?.trim() || `📢 Kabar Kolaborasi untuk ${p.serverName}`,
            description: message.trim(),
          })
        );
        sent++;
      } catch {
        failed++;
      }
    }
    return c.json({ total: targets.length, sent, failed });
  });

  api.post("/guilds/:guildId/ops/partners/panel/send", async (c) => {
    const guildId = c.req.param("guildId");
    const { channelId } = (await c.req.json()) as { channelId?: string };
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild || !channelId) return c.json({ error: "Bot offline / channel belum dipilih." }, 400);
    const ch = await guild.channels.fetch(channelId).catch(() => null);
    if (!ch || !ch.isTextBased() || !("send" in ch)) return c.json({ error: "Channel tidak ditemukan." }, 404);
    const sent = await ch.send(buildPartnerHubPayload(db.getGuildConfig(guildId)));
    return c.json({ ok: true, messageId: sent.id });
  });

  api.get("/guilds/:guildId/ops/aspirations", (c) => {
    const guildId = c.req.param("guildId");
    // Strip senderUserId so Humas never sees real identity!
    const items = db.p4ops.listAnonAspirations(guildId).map(({ senderUserId: _hidden, ...rest }) => rest);
    return c.json({ aspirations: items });
  });

  api.post("/guilds/:guildId/ops/aspirations/:id/reply", async (c) => {
    const guildId = c.req.param("guildId");
    const id = Number(c.req.param("id"));
    const user = c.get("user");
    const { text } = (await c.req.json()) as { text?: string };
    if (!text?.trim()) return c.json({ error: "Pesan balasan kosong." }, 400);
    const asp = db.p4ops.appendAnonMessage(guildId, id, {
      from: "humas",
      authorLabel: `Tim Humas (${user.username})`,
      text: text.trim(),
    });
    if (!asp) return c.json({ error: "Aspirasi tidak ditemukan." }, 404);

    let dmSent = false;
    try {
      const cfg = db.getGuildConfig(guildId);
      const u = await bot.client.users.fetch(asp.senderUserId);
      await u.send(
        buildV2Card({
          accentColor: 0x8b5cf6,
          eyebrow: `${cfg.brand.serverName} · Balasan Humas (Anon #${asp.id})`,
          title: "💬 Balasan Baru dari Tim Humas",
          description: text.trim(),
          components: [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder()
                .setCustomId(`part_anon_reply:${guildId}:${asp.id}`)
                .setLabel("Balas ke Humas (Tetap Anonim)")
                .setEmoji("💬")
                .setStyle(ButtonStyle.Primary)
            ),
          ],
        })
      );
      dmSent = true;
    } catch {
      dmSent = false;
    }
    const { senderUserId: _hidden, ...safe } = asp;
    return c.json({ aspiration: safe, dmSent });
  });

  api.post("/guilds/:guildId/ops/aspirations/:id/close", (c) => {
    db.p4ops.closeAnonAspiration(c.req.param("guildId"), Number(c.req.param("id")));
    return c.json({ ok: true });
  });

  // ===================== WAVE 4E: INVITE TRACKER =====================
  api.get("/guilds/:guildId/ops/invites", (c) => {
    const guildId = c.req.param("guildId");
    return c.json({
      leaderboard: db.p4ops.listInviteLeaderboard(guildId, 25),
      campaigns: db.p4ops.getCampaignBreakdown(guildId),
    });
  });
}
