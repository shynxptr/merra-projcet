import { createDefaultModerationConfig, renderModTemplate } from "@merra/shared";
import type { AppHono, RouteDeps } from "./types.js";
import { resolveGuildIdBySlugOrId } from "./public.routes.js";
import {
  applyDiscordSanction,
  buildModPanelPayload,
  createAndExecuteModCase,
} from "../../modules/moderation/index.js";

export function registerWave4AAdminRoutes(api: AppHono, deps: RouteDeps): void {
  const { db, bot } = deps;

  api.get("/guilds/:guildId/moderation/summary", (c) => {
    const guildId = c.req.param("guildId");
    const status = c.req.query("status") || "all";
    const targetUserId = c.req.query("targetUserId") || undefined;
    const stats = db.p4.getModStats(guildId);
    const cases = db.p4.listCases(guildId, { status, targetUserId, limit: 150 });
    const staffEvals = db.p4.listStaffEvals(guildId, 100);
    return c.json({ stats, cases, staffEvals });
  });

  api.get("/guilds/:guildId/moderation/cases/export.csv", (c) => {
    const guildId = c.req.param("guildId");
    const rows = db.p4.listCases(guildId, { limit: 500 });
    const header =
      "ID,Status,TargetUserId,TargetUsername,RuleCode,Pasal,PointsAdded,TotalPoints,Action,Moderator,Approver,Reason,CreatedAt";
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = rows.map((r) =>
      [
        r.id,
        r.status,
        r.targetUserId,
        esc(r.targetUsername),
        r.ruleCode,
        esc(r.pasalLabel),
        r.pointsAdded,
        r.totalPointsAfter,
        esc(r.actionLabel),
        esc(r.moderatorName),
        esc(r.approverName ?? ""),
        esc(r.reason),
        r.createdAt,
      ].join(",")
    );
    return c.body([header, ...lines].join("\n"), 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mod-cases-${guildId}.csv"`,
    });
  });

  api.post("/guilds/:guildId/moderation/cases", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = (await c.req.json()) as {
      targetUserId?: string;
      targetUsername?: string;
      ruleCode?: string;
      pointsAdded?: number;
      reason?: string;
      evidenceUrl?: string;
      bypassTwoKey?: boolean;
    };

    const targetUserId = String(body.targetUserId ?? "").replace(/\D/g, "");
    const ruleCode = String(body.ruleCode ?? "").trim();
    const reason = String(body.reason ?? "").trim();
    if (!targetUserId || !ruleCode || !reason) {
      return c.json({ error: "Target User ID, Kode Pasal, dan Alasan wajib diisi." }, 400);
    }

    const cfg = db.getGuildConfig(guildId);
    const rule = cfg.phase4.moderation.rules.find((r) => r.code === ruleCode);
    if (!rule) {
      return c.json({ error: `Pasal dengan kode ${ruleCode} tidak ditemukan.` }, 404);
    }

    const guild = bot.client.guilds.cache.get(guildId) ?? null;
    const result = await createAndExecuteModCase({
      db,
      guild,
      guildId,
      targetUserId,
      targetUsername: String(body.targetUsername ?? "").trim() || targetUserId,
      moderatorId: user.id,
      moderatorName: user.username,
      rule,
      pointsAdded: body.pointsAdded ? Number(body.pointsAdded) : undefined,
      reason,
      evidenceUrl: body.evidenceUrl?.trim() || null,
      forceBypassTwoKey: Boolean(body.bypassTwoKey),
    });

    db.addAuditLog(guildId, user.id, user.username, "moderation.case.create", {
      caseId: result.record.id,
      ruleCode,
      targetUserId,
      status: result.record.status,
    });
    return c.json(result, 201);
  });

  api.post("/guilds/:guildId/moderation/cases/:caseId/approve", async (c) => {
    const guildId = c.req.param("guildId");
    const caseId = Number(c.req.param("caseId"));
    const user = c.get("user");
    const existing = db.p4.getCaseById(guildId, caseId);
    if (!existing || existing.status !== "pending_approval") {
      return c.json({ error: "Case tidak ditemukan atau tidak dalam status pending approval." }, 404);
    }
    const updated = db.p4.updateCase(guildId, caseId, {
      status: "executed",
      approverId: user.id,
      approverName: user.username,
    })!;
    const cfg = db.getGuildConfig(guildId);
    const guild = bot.client.guilds.cache.get(guildId);
    let discordResult: { discordApplied: boolean; discordError?: string; dmSent: boolean } = {
      discordApplied: false,
      dmSent: false,
    };
    if (guild) {
      discordResult = await applyDiscordSanction({ guild, cfg, record: updated });
    }
    db.addAuditLog(guildId, user.id, user.username, "moderation.case.approve", { caseId });
    return c.json({ record: updated, ...discordResult });
  });

  api.post("/guilds/:guildId/moderation/cases/:caseId/reject", (c) => {
    const guildId = c.req.param("guildId");
    const caseId = Number(c.req.param("caseId"));
    const user = c.get("user");
    const existing = db.p4.getCaseById(guildId, caseId);
    if (!existing || existing.status !== "pending_approval") {
      return c.json({ error: "Case tidak ditemukan atau bukan pending approval." }, 404);
    }
    const updated = db.p4.updateCase(guildId, caseId, {
      status: "rejected",
      approverId: user.id,
      approverName: user.username,
    })!;
    db.addAuditLog(guildId, user.id, user.username, "moderation.case.reject", { caseId });
    return c.json({ record: updated });
  });

  api.post("/guilds/:guildId/moderation/cases/:caseId/appeal", async (c) => {
    const guildId = c.req.param("guildId");
    const caseId = Number(c.req.param("caseId"));
    const user = c.get("user");
    const body = (await c.req.json().catch(() => ({}))) as { note?: string };
    const existing = db.p4.getCaseById(guildId, caseId);
    if (!existing) {
      return c.json({ error: "Case tidak ditemukan." }, 404);
    }
    const updated = db.p4.updateCase(guildId, caseId, {
      status: "appealed",
      approverId: user.id,
      approverName: user.username,
      appealNote: body.note?.trim() || "Banding disetujui via Admin Studio",
    })!;

    const cfg = db.getGuildConfig(guildId);
    const guild = bot.client.guilds.cache.get(guildId);
    if (guild) {
      try {
        const target = await bot.client.users.fetch(existing.targetUserId);
        const dm = renderModTemplate(cfg.phase4.moderation.templates.appealApprovedDm, {
          user: `<@${existing.targetUserId}>`,
          pasal: existing.pasalLabel,
          server_name: cfg.brand.serverName || guild.name,
        });
        await target.send({ content: dm.slice(0, 2000) });
      } catch {
        // ignore closed DM
      }
    }
    db.addAuditLog(guildId, user.id, user.username, "moderation.case.appeal", { caseId });
    return c.json({ record: updated });
  });

  api.post("/guilds/:guildId/moderation/staff-evals", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = (await c.req.json()) as {
      targetStaffId?: string;
      targetStaffName?: string;
      ruleCode?: string;
      sanction?: string;
      notes?: string;
      evidenceUrl?: string;
    };
    const targetStaffId = String(body.targetStaffId ?? "").replace(/\D/g, "");
    const ruleCode = String(body.ruleCode ?? "").trim();
    const sanction = String(body.sanction ?? "").trim();
    const notes = String(body.notes ?? "").trim();
    if (!targetStaffId || !ruleCode || !sanction || !notes) {
      return c.json({ error: "Staff ID, Kode Pasal Bab V, Sanksi, dan Catatan wajib diisi." }, 400);
    }
    const cfg = db.getGuildConfig(guildId);
    const staffRule = cfg.phase4.moderation.staffRules.find((r) => r.code === ruleCode);
    const record = db.p4.createStaffEval({
      guildId,
      targetStaffId,
      targetStaffName: body.targetStaffName?.trim() || targetStaffId,
      evaluatorId: user.id,
      evaluatorName: user.username,
      ruleCode,
      ruleTitle: staffRule?.title ?? ruleCode,
      sanction,
      notes,
      evidenceUrl: body.evidenceUrl?.trim() || null,
    });
    db.addAuditLog(guildId, user.id, user.username, "moderation.staff_eval.create", {
      evalId: record.id,
      ruleCode,
    });
    return c.json({ record }, 201);
  });

  api.patch("/guilds/:guildId/moderation/staff-evals/:id", async (c) => {
    const guildId = c.req.param("guildId");
    const id = Number(c.req.param("id"));
    const body = (await c.req.json()) as { status?: "recorded" | "resolved" | "revoked" };
    if (!body.status || !["recorded", "resolved", "revoked"].includes(body.status)) {
      return c.json({ error: "Status tidak valid." }, 400);
    }
    const record = db.p4.updateStaffEvalStatus(guildId, id, body.status);
    if (!record) return c.json({ error: "Evaluasi tidak ditemukan." }, 404);
    return c.json({ record });
  });

  api.post("/guilds/:guildId/moderation/reset-preset", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const fresh = createDefaultModerationConfig();
    cfg.phase4.moderation = {
      ...fresh,
      modLogChannelId: cfg.phase4.moderation.modLogChannelId,
      approvalChannelId: cfg.phase4.moderation.approvalChannelId,
      modRoleIds: cfg.phase4.moderation.modRoleIds,
      approverRoleIds: cfg.phase4.moderation.approverRoleIds,
      protectedRoleIds: cfg.phase4.moderation.protectedRoleIds,
    };
    const saved = db.saveGuildConfig(cfg);
    db.addAuditLog(guildId, user.id, user.username, "moderation.preset.reset", {});
    return c.json({ config: saved });
  });

  api.post("/guilds/:guildId/moderation/panel/send", async (c) => {
    const guildId = c.req.param("guildId");
    const body = (await c.req.json()) as { channelId?: string };
    const channelId = String(body.channelId ?? "").trim();
    if (!channelId) return c.json({ error: "Pilih channel tujuan dulu." }, 400);
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) {
      return c.json({ error: "Bot sedang offline / Demo Mode — hubungkan bot ke Discord untuk kirim panel." }, 400);
    }
    const ch = await guild.channels.fetch(channelId).catch(() => null);
    if (!ch || !ch.isTextBased() || !("send" in ch)) {
      return c.json({ error: "Channel teks tidak ditemukan." }, 404);
    }
    const cfg = db.getGuildConfig(guildId);
    const sent = await ch.send(buildModPanelPayload(cfg));
    return c.json({ ok: true, messageId: sent.id });
  });
}

export function registerWave4APublicRoutes(publicApi: AppHono, deps: RouteDeps): void {
  const { db } = deps;

  publicApi.get("/:slugOrId/rulebook", (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("slugOrId"));
    const cfg = db.getGuildConfig(guildId);
    const modCfg = cfg.phase4.moderation;
    if (!modCfg.showPublicRulebook) {
      return c.json({ enabled: false, serverName: cfg.brand.serverName, babs: [], rules: [], pointTiers: [] });
    }
    const serverName = cfg.brand.serverName || "Server";
    return c.json({
      enabled: true,
      serverName,
      maxPoints: modCfg.maxPoints,
      panelFooter: renderModTemplate(modCfg.panelFooter, { server_name: serverName }),
      babs: modCfg.babs,
      rules: modCfg.rules.map((r) => ({
        ...r,
        summary: renderModTemplate(r.summary, { server_name: serverName }),
      })),
      pointTiers: modCfg.pointTiers,
    });
  });
}
