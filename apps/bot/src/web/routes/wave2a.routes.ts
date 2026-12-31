import { Hono } from "hono";
import { STUDIO_BLUEPRINT_PRESETS } from "@merra/shared";
import type { SessionUser } from "../auth.js";
import type { RouteDeps } from "./types.js";
import { openFrictionlessTicket } from "../../modules/tickets/index.js";
import { renderServerCheatSheetPng } from "../../modules/guide/index.js";
import { getReadOnlyNotice } from "../../core/phase2-helpers.js";

function renderTranscriptText(
  ticket: { ticketNumber: number; ownerName: string; status: string; createdAt: string },
  messages: Array<{ authorName: string; isStaff: boolean; content: string; createdAt: string }>
): string {
  const header = [
    `=== TRANSKRIP TIKET #${String(ticket.ticketNumber).padStart(4, "0")} ===`,
    `Pemilik : ${ticket.ownerName}`,
    `Status  : ${ticket.status}`,
    `Dibuat  : ${ticket.createdAt}`,
    `Total   : ${messages.length} pesan`,
    "==========================================",
    "",
  ].join("\n");
  const body = messages
    .map((m) => `[${m.createdAt.replace("T", " ").slice(0, 19)}] ${m.isStaff ? "[STAFF] " : ""}${m.authorName}: ${m.content}`)
    .join("\n");
  return header + body + "\n";
}

function renderTranscriptMarkdown(
  ticket: { ticketNumber: number; ownerName: string; status: string; createdAt: string },
  messages: Array<{ authorName: string; isStaff: boolean; content: string; createdAt: string }>
): string {
  const header = [
    `# Transkrip Tiket #${String(ticket.ticketNumber).padStart(4, "0")}`,
    "",
    `- **Pemilik:** ${ticket.ownerName}`,
    `- **Status:** ${ticket.status}`,
    `- **Dibuat:** ${ticket.createdAt}`,
    "",
    "---",
    "",
  ].join("\n");
  const body = messages
    .map(
      (m) =>
        `**${m.authorName}**${m.isStaff ? " _(Staff)_" : ""} · \`${m.createdAt.replace("T", " ").slice(0, 19)}\`\n\n${m.content}\n`
    )
    .join("\n---\n\n");
  return header + body;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderTranscriptPrintHtml(
  ticket: { ticketNumber: number; ownerName: string; status: string; createdAt: string },
  messages: Array<{ authorName: string; isStaff: boolean; content: string; createdAt: string }>
): string {
  const rows = messages
    .map(
      (m) => `
      <div class="msg ${m.isStaff ? "staff" : ""}">
        <div class="meta"><strong>${escapeHtml(m.authorName)}</strong> ${m.isStaff ? '<span class="badge">STAFF</span>' : ""} <span>${escapeHtml(m.createdAt.replace("T", " ").slice(0, 19))}</span></div>
        <div class="body">${escapeHtml(m.content).replace(/\n/g, "<br/>")}</div>
      </div>`
    )
    .join("");
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"/><title>Transkrip Tiket #${String(ticket.ticketNumber).padStart(4, "0")}</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;max-width:780px;margin:24px auto;padding:0 16px;color:#111827;line-height:1.5}
    h1{font-size:20px;margin-bottom:4px}.sub{color:#6b7280;font-size:13px;margin-bottom:20px}
    .msg{border:1px solid #e5e7eb;border-radius:10px;padding:12px 14px;margin-bottom:10px}
    .msg.staff{background:#eef2ff;border-color:#c7d2fe}
    .meta{font-size:12px;color:#6b7280;margin-bottom:4px;display:flex;gap:8px;align-items:center}
    .badge{background:#4f46e5;color:#fff;font-size:10px;padding:1px 6px;border-radius:999px;font-weight:700}
    .body{font-size:14px;white-space:pre-wrap}
    @media print{.no-print{display:none}}
  </style></head><body>
  <button class="no-print" onclick="window.print()" style="float:right;padding:8px 14px;border-radius:8px;border:1px solid #d1d5db;cursor:pointer">🖨️ Cetak / Simpan PDF</button>
  <h1>Transkrip Tiket #${String(ticket.ticketNumber).padStart(4, "0")}</h1>
  <div class="sub">Pemilik: ${escapeHtml(ticket.ownerName)} · Status: ${escapeHtml(ticket.status)} · Dibuat: ${escapeHtml(ticket.createdAt)}</div>
  ${rows || "<p>Belum ada pesan dalam tiket ini.</p>"}
  </body></html>`;
}

export function registerWave2AAdminRoutes(
  api: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db, bot, getIo } = deps;

  // List & filter tickets (Admin)
  api.get("/guilds/:guildId/tickets", (c) => {
    const guildId = c.req.param("guildId");
    const status = c.req.query("status");
    const label = c.req.query("label");
    const tickets = db.p2.listTickets(guildId, { status: status || undefined, label: label || undefined });
    return c.json({ tickets });
  });

  // Get ticket detail & transcript (JSON / txt / md / html)
  api.get("/guilds/:guildId/tickets/:ticketId/transcript", (c) => {
    const guildId = c.req.param("guildId");
    const ticketId = c.req.param("ticketId");
    const format = c.req.query("format") || "json";
    const ticket = db.p2.getTicket(ticketId);
    if (!ticket || ticket.guildId !== guildId) return c.json({ error: "Tiket tidak ditemukan" }, 404);
    const messages = db.p2.listTicketMessages(ticketId);

    if (format === "txt") {
      return c.body(renderTranscriptText(ticket, messages), 200, {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="ticket-${ticket.ticketNumber}.txt"`,
      });
    }
    if (format === "md") {
      return c.body(renderTranscriptMarkdown(ticket, messages), 200, {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="ticket-${ticket.ticketNumber}.md"`,
      });
    }
    if (format === "html") {
      return c.html(renderTranscriptPrintHtml(ticket, messages));
    }
    return c.json({ ticket, messages });
  });

  // Create temporary read-only share link (24h / 7d)
  api.post("/guilds/:guildId/tickets/:ticketId/share", async (c) => {
    const guildId = c.req.param("guildId");
    const ticketId = c.req.param("ticketId");
    const user = c.get("user");
    const ticket = db.p2.getTicket(ticketId);
    if (!ticket || ticket.guildId !== guildId) return c.json({ error: "Tiket tidak ditemukan" }, 404);
    const body = await c.req.json().catch(() => ({}));
    const hours = Math.min(168, Math.max(1, Number(body.hours ?? 24)));
    const link = db.p2.createTicketShareLink(ticketId, guildId, user.id, hours);
    return c.json({
      ...link,
      url: `${deps.env.publicUrl.replace(/\/$/, "")}/api/public/transcript-share/${link.token}`,
    });
  });

  // Update ticket labels / status from Admin Studio
  api.patch("/guilds/:guildId/tickets/:ticketId", async (c) => {
    const guildId = c.req.param("guildId");
    const ticketId = c.req.param("ticketId");
    const ticket = db.p2.getTicket(ticketId);
    if (!ticket || ticket.guildId !== guildId) return c.json({ error: "Tiket tidak ditemukan" }, 404);
    const body = await c.req.json().catch(() => ({}));
    db.p2.updateTicket(ticketId, {
      status: body.status,
      labels: Array.isArray(body.labels) ? body.labels.map(String) : undefined,
      closedAt: body.status === "closed" ? new Date().toISOString() : undefined,
    });
    return c.json({ ticket: db.p2.getTicket(ticketId) });
  });

  // Guide analytics & Cheat Sheet PNG
  api.get("/guilds/:guildId/guide/analytics", (c) => {
    const guildId = c.req.param("guildId");
    return c.json({ analytics: db.p2.listGuideAnalytics(guildId) });
  });

  api.get("/guilds/:guildId/guide/cheatsheet.png", async (c) => {
    const guildId = c.req.param("guildId");
    const cfg = db.getGuildConfig(guildId);
    const png = await renderServerCheatSheetPng(cfg);
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
  });

  // Demo Data Seeder & 1-Click Clear Demo Data
  api.post("/guilds/:guildId/demo/seed", (c) => {
    const guildId = c.req.param("guildId");
    const res = db.p2.seedDemoData(guildId);
    return c.json(res);
  });

  api.post("/guilds/:guildId/demo/clear", (c) => {
    const guildId = c.req.param("guildId");
    const removed = db.p2.clearDemoData(guildId);
    return c.json({ cleared: true, removed });
  });

  // Studio Blueprint Presets (4 Starter Presets)
  api.get("/presets", (c) => c.json({ presets: STUDIO_BLUEPRINT_PRESETS }));

  api.post("/guilds/:guildId/presets/:presetId", (c) => {
    const guildId = c.req.param("guildId");
    const presetId = c.req.param("presetId");
    const preset = STUDIO_BLUEPRINT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return c.json({ error: "Preset tidak ditemukan" }, 404);
    const cfg = db.getGuildConfig(guildId);
    const updated = db.saveGuildConfig({
      ...cfg,
      brand: {
        ...cfg.brand,
        primaryColor: preset.primaryColor,
        secondaryColor: preset.secondaryColor,
      },
      phase2: {
        ...cfg.phase2,
        publicSite: {
          ...cfg.phase2.publicSite,
          heroDescription: cfg.phase2.publicSite.heroDescription || preset.description,
        },
      },
    });
    getIo()?.to(`guild:${guildId}`).emit("config:updated", updated);
    return c.json({ applied: preset, config: updated });
  });
}

export function registerWave2AMemberRoutes(
  memberApi: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db, bot } = deps;

  // Role Hub overview with live member counts & user's active roles
  memberApi.get("/:guildId/rolehub", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const guild = bot.client.guilds.cache.get(guildId);
    const member = guild ? await guild.members.fetch(user.id).catch(() => null) : null;

    const groups = cfg.phase2.rolehub.groups.map((g) => ({
      ...g,
      items: g.items.map((item) => {
        const liveRole = guild && item.roleId ? guild.roles.cache.get(item.roleId) : null;
        return {
          ...item,
          memberCount: liveRole ? liveRole.members.size : 0,
          hasRole: member && item.roleId ? member.roles.cache.has(item.roleId) : false,
        };
      }),
    }));

    return c.json({
      enabled: cfg.modules["rolehub"]?.enabled ?? true,
      readOnly: getReadOnlyNotice(cfg, "rolehub"),
      groups,
      snooze: db.p2.getRoleSnooze(guildId, user.id),
    });
  });

  // Batch Save Self-Roles from Member Portal (1 save action)
  memberApi.post("/:guildId/rolehub/batch", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const ro = getReadOnlyNotice(cfg, "rolehub");
    if (ro) return c.json({ error: ro }, 403);

    const body = await c.req.json().catch(() => ({}));
    const selectedRoleIds: string[] = Array.isArray(body.roleIds) ? body.roleIds.map(String) : [];

    const managedRoleIds = new Set<string>();
    for (const g of cfg.phase2.rolehub.groups) {
      for (const item of g.items) {
        if (item.roleId) managedRoleIds.add(item.roleId);
      }
    }

    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) {
      return c.json({ ok: true, demoMode: true, savedRoleIds: selectedRoleIds.filter((r) => managedRoleIds.has(r)) });
    }
    const member = await guild.members.fetch(user.id).catch(() => null);
    if (!member) return c.json({ error: "Kamu belum bergabung di server ini." }, 404);

    let added = 0;
    let removed = 0;
    for (const roleId of managedRoleIds) {
      const shouldHave = selectedRoleIds.includes(roleId);
      const hasNow = member.roles.cache.has(roleId);
      if (shouldHave && !hasNow) {
        await member.roles.add(roleId, "Merra Portal Batch Role Save").catch(() => null);
        added++;
      } else if (!shouldHave && hasNow) {
        await member.roles.remove(roleId, "Merra Portal Batch Role Save").catch(() => null);
        removed++;
      }
    }
    return c.json({ ok: true, added, removed });
  });

  // Member Tickets: list own tickets + open frictionless ticket from Portal
  memberApi.get("/:guildId/tickets", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const tickets = db.p2.listTickets(guildId, { ownerId: user.id });
    const cfg = db.getGuildConfig(guildId);
    return c.json({
      categories: cfg.phase2.tickets.categories,
      readOnly: getReadOnlyNotice(cfg, "tickets"),
      tickets,
    });
  });

  memberApi.post("/:guildId/tickets/open", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const categoryId = String(body.categoryId || "");
    const cfg = db.getGuildConfig(guildId);
    const ro = getReadOnlyNotice(cfg, "tickets");
    if (ro) return c.json({ error: ro }, 403);

    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) {
      const cat = cfg.phase2.tickets.categories.find((ct) => ct.id === categoryId) ?? cfg.phase2.tickets.categories[0];
      const ticket = db.p2.createTicket({
        guildId,
        categoryId: cat?.id ?? "cat-general",
        channelId: `portal-demo-${Date.now()}`,
        ownerId: user.id,
        ownerName: user.username,
        isDemo: true,
      });
      return c.json({ ok: true, demoMode: true, ticket });
    }

    const member = await guild.members.fetch(user.id).catch(() => null);
    if (!member) return c.json({ error: "Kamu harus tergabung di server untuk membuka tiket." }, 404);

    try {
      const opened = await openFrictionlessTicket({
        guild,
        member,
        categoryId,
        ctx: {
          client: bot.client,
          db,
          env: deps.env,
          eventsBus: deps.eventsBus,
          logger: deps.logger,
          broadcastConfigUpdate: (gid) => deps.getIo()?.to(`guild:${gid}`).emit("config:updated", db.getGuildConfig(gid)),
          refreshPresence: async () => {},
        },
      });
      return c.json({ ok: true, ticket: db.p2.getTicket(opened.ticketId), ...opened });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "Gagal membuka tiket." }, 400);
    }
  });

  memberApi.get("/:guildId/tickets/:ticketId/transcript", (c) => {
    const guildId = c.req.param("guildId");
    const ticketId = c.req.param("ticketId");
    const user = c.get("user");
    const format = c.req.query("format") || "json";
    const ticket = db.p2.getTicket(ticketId);
    if (!ticket || ticket.guildId !== guildId) return c.json({ error: "Tiket tidak ditemukan" }, 404);
    if (ticket.ownerId !== user.id && !deps.env.devBypassAuth) {
      return c.json({ error: "Kamu hanya bisa melihat transkrip tiket milikmu sendiri." }, 403);
    }
    const messages = db.p2.listTicketMessages(ticketId);
    if (format === "txt") {
      return c.body(renderTranscriptText(ticket, messages), 200, { "Content-Type": "text/plain; charset=utf-8" });
    }
    if (format === "md") {
      return c.body(renderTranscriptMarkdown(ticket, messages), 200, { "Content-Type": "text/markdown; charset=utf-8" });
    }
    if (format === "html") {
      return c.html(renderTranscriptPrintHtml(ticket, messages));
    }
    return c.json({ ticket, messages });
  });

  // Member Quick Status Control (AFK / Hiatus / Ping Snooze)
  memberApi.get("/:guildId/status-control", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    return c.json({
      afk: db.p2.getAfk(guildId, user.id),
      snooze: db.p2.getRoleSnooze(guildId, user.id),
      prefs: db.p2.getMemberPrefs(guildId, user.id),
    });
  });

  memberApi.post("/:guildId/status-control/afk", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    if (body.clear) {
      const prev = db.p2.clearAfk(guildId, user.id);
      return c.json({ cleared: true, previous: prev });
    }
    const mode = body.mode === "hiatus" ? "hiatus" : "afk";
    const reason = String(body.reason || (mode === "hiatus" ? "Sedang istirahat" : "Sedang AFK"));
    const expiresAt = body.days ? new Date(Date.now() + Number(body.days) * 86400_000).toISOString() : null;
    const record = db.p2.setAfk(guildId, user.id, mode, reason, expiresAt);
    return c.json({ ok: true, afk: record });
  });

  // Member Notification Prefs & Fallback Inbox
  memberApi.patch("/:guildId/prefs", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const current = db.p2.getMemberPrefs(guildId, user.id);
    const prefs = db.p2.saveMemberPrefs({
      ...current,
      dmReminder: body.dmReminder !== undefined ? Boolean(body.dmReminder) : current.dmReminder,
      dmBookmark: body.dmBookmark !== undefined ? Boolean(body.dmBookmark) : current.dmBookmark,
      dmTranscript: body.dmTranscript !== undefined ? Boolean(body.dmTranscript) : current.dmTranscript,
      dmCapsule: body.dmCapsule !== undefined ? Boolean(body.dmCapsule) : current.dmCapsule,
      dmBirthday: body.dmBirthday !== undefined ? Boolean(body.dmBirthday) : current.dmBirthday,
      dmGiveaway: body.dmGiveaway !== undefined ? Boolean(body.dmGiveaway) : current.dmGiveaway,
      birthdayPrivacy: body.birthdayPrivacy ?? current.birthdayPrivacy,
      locale: body.locale ?? current.locale,
      themeMode: body.themeMode ?? current.themeMode,
      pinnedMenus: Array.isArray(body.pinnedMenus) ? body.pinnedMenus.slice(0, 4).map(String) : current.pinnedMenus,
    });
    return c.json({ prefs });
  });

  memberApi.post("/:guildId/prefs/inbox/read", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    db.p2.markFallbackInboxRead(guildId, user.id);
    return c.json({ ok: true });
  });
}

export function registerWave2APublicRoutes(
  pub: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db } = deps;

  // Read-only Temporary Ticket Share Link
  pub.get("/transcript-share/:token", (c) => {
    const token = c.req.param("token");
    const link = db.p2.getTicketShareLink(token);
    if (!link) return c.html("<h2>Link transkrip sudah kedaluwarsa atau tidak valid.</h2>", 410);
    const ticket = db.p2.getTicket(link.ticketId);
    if (!ticket) return c.html("<h2>Tiket tidak ditemukan.</h2>", 404);
    const messages = db.p2.listTicketMessages(ticket.id);
    const format = c.req.query("format");
    if (format === "json") return c.json({ ticket, messages, expiresAt: link.expiresAt });
    return c.html(renderTranscriptPrintHtml(ticket, messages));
  });
}
