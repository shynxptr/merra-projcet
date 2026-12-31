import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { renderModTemplate, resolveModPointTier } from "@merra/shared";
import { MerraDatabase } from "../src/core/database.js";
import { moderationModule } from "../src/modules/moderation/index.js";

test("Phase 4A: Default Pasal-Pasal preset & per-server zero-hardcode customization", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-p4-cfg-"));
  const db = new MerraDatabase(tmpDir);
  assert.ok(db.getSchemaVersion() >= 5, "Schema version should be >= 5");

  const cfg = db.getGuildConfig("guild-p4");
  cfg.brand.serverName = "Komunitas Nusantara";
  assert.equal(cfg.phase4.moderation.babs.length, 4);
  assert.equal(cfg.phase4.moderation.rules.length, 32);
  assert.equal(cfg.phase4.moderation.staffRules.length, 3);

  // Customize per server: add custom Pasal 99
  cfg.phase4.moderation.rules.unshift({
    code: "B1-P99-A1",
    bab: "I",
    babLabel: "Bab I Pasal 99 Ayat 1",
    pasal: 99,
    ayat: 1,
    pasalTitle: "Aturan Khusus Server Ini",
    shortLabel: "Pasal 99 Ayat 1 (2 Poin) — Aturan Custom",
    summary: "Dilarang spoiler film baru di {server_name}.",
    pointsOptions: [2],
  });
  db.saveGuildConfig(cfg);

  const reloaded = db.getGuildConfig("guild-p4");
  assert.equal(reloaded.phase4.moderation.rules.length, 33);
  assert.equal(reloaded.phase4.moderation.rules[0]!.code, "B1-P99-A1");

  const rendered = renderModTemplate(reloaded.phase4.moderation.rules[0]!.summary, {
    server_name: reloaded.brand.serverName,
  });
  assert.equal(rendered, "Dilarang spoiler film baru di Komunitas Nusantara.");

  const tier3 = resolveModPointTier(reloaded.phase4.moderation, 3);
  assert.equal(tier3.actionType, "timeout_24h");
  const tier6 = resolveModPointTier(reloaded.phase4.moderation, 6);
  assert.equal(tier6.actionType, "perm_ban");
  assert.equal(tier6.requireTwoKey, true);
});

test("Phase 4A: Phase4Store points accumulation, Two-Key approval, appeal revocation & Staff Bab V", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-p4-db-"));
  const db = new MerraDatabase(tmpDir);
  const gid = "guild-mod-test";

  // Case 1: +2 points executed
  const c1 = db.p4.createCase({
    guildId: gid,
    targetUserId: "u-100",
    targetUsername: "Raka",
    moderatorId: "m-1",
    moderatorName: "ModA",
    ruleCode: "B2-P6-A2",
    pasalLabel: "Bab II Pasal 6 Ayat 2",
    pointsAdded: 2,
    totalPointsAfter: 2,
    actionType: "timeout_1h",
    actionLabel: "Timeout 1 Jam",
    reason: "Flood chat",
    status: "executed",
    expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  });
  assert.equal(db.p4.getActivePointsForUser(gid, "u-100"), 2);

  // Case 2: +4 points pending Two-Key approval (should NOT count toward active points yet)
  const c2 = db.p4.createCase({
    guildId: gid,
    targetUserId: "u-100",
    targetUsername: "Raka",
    moderatorId: "m-1",
    moderatorName: "ModA",
    ruleCode: "B3-P12-A2",
    pasalLabel: "Bab III Pasal 12 Ayat 2",
    pointsAdded: 4,
    totalPointsAfter: 6,
    actionType: "perm_ban",
    actionLabel: "Permanent Ban",
    reason: "Scam link",
    status: "pending_approval",
  });
  assert.equal(db.p4.getActivePointsForUser(gid, "u-100"), 2);

  // Approve Two-Key -> active points become 6
  db.p4.updateCase(gid, c2.id, { status: "executed", approverId: "a-1", approverName: "AdminB" });
  assert.equal(db.p4.getActivePointsForUser(gid, "u-100"), 6);

  // Appeal Case 1 -> active points drop to 4
  db.p4.updateCase(gid, c1.id, { status: "appealed", appealNote: "Salah paham" });
  assert.equal(db.p4.getActivePointsForUser(gid, "u-100"), 4);

  // Due Temp Ban check
  const c3 = db.p4.createCase({
    guildId: gid,
    targetUserId: "u-200",
    targetUsername: "Budi",
    moderatorId: "m-1",
    moderatorName: "ModA",
    ruleCode: "B3-P9-A1",
    pasalLabel: "Bab III Pasal 9 Ayat 1",
    pointsAdded: 5,
    totalPointsAfter: 5,
    actionType: "temp_ban_7d",
    actionLabel: "Temporary Ban 7 Hari",
    reason: "Invite liar",
    status: "executed",
    unbanAt: new Date(Date.now() - 60_000).toISOString(),
  });
  const due = db.p4.listDueTempBans();
  assert.equal(due.length, 1);
  assert.equal(due[0]!.id, c3.id);

  // Staff Bab V Evaluation
  const ev = db.p4.createStaffEval({
    guildId: gid,
    targetStaffId: "s-1",
    targetStaffName: "StaffX",
    evaluatorId: "owner-1",
    evaluatorName: "Owner",
    ruleCode: "B5-P15",
    ruleTitle: "Bab V Pasal 15 — Anti-Leak",
    sanction: "SP1",
    notes: "Membocorkan screenshot internal",
  });
  assert.equal(ev.status, "recorded");
  assert.equal(db.p4.getModStats(gid).staffEvals, 1);
});

test("Phase 4A: Moderation slash commands register validly with Discord builder", () => {
  assert.equal(moderationModule.id, "moderation");
  assert.ok((moderationModule.commands?.length ?? 0) >= 5);
  for (const cmd of moderationModule.commands ?? []) {
    const json = cmd.data.toJSON();
    assert.ok(json.name.length > 0);
    assert.ok(json.description.length <= 100, `Command /${json.name} description exceeds 100 chars`);
  }
});
