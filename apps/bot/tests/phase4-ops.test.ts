import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MerraDatabase } from "../src/core/database.js";
import {
  buildStaffHubPayload,
  stafftrackModule,
  validateStaffChatMessage,
} from "../src/modules/stafftrack/index.js";
import {
  buildOprecPanelPayload,
  buildOprecReviewCard,
  recruitmentModule,
} from "../src/modules/recruitment/index.js";
import {
  buildPartnerHubPayload,
  partnershipModule,
} from "../src/modules/partnership/index.js";
import { invitesModule } from "../src/modules/invites/index.js";

test("Wave 4B: Staff Hybrid Attendance, Smart Chat Filter, Duty, Memo, Tasks, Kudos & Heatmap", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-4b-"));
  const db = new MerraDatabase(dir);
  assert.ok(db.getSchemaVersion() >= 6);

  const cfg = db.getGuildConfig("g-4b");
  assert.equal(cfg.phase4.stafftrack.defaultDailyChatTarget, 0); // optional by default

  // Smart chat validator
  assert.equal(validateStaffChatMessage("halo", cfg.phase4.stafftrack).valid, false);
  assert.equal(validateStaffChatMessage("tes tes tes tes tes", cfg.phase4.stafftrack).valid, false);
  assert.equal(validateStaffChatMessage("!ping halo semua teman", cfg.phase4.stafftrack).valid, false);
  assert.equal(
    validateStaffChatMessage("Halo selamat malam teman teman semua di general!", cfg.phase4.stafftrack).valid,
    true
  );

  // Duty toggle & KPI
  const on = db.p4ops.toggleStaffDuty("g-4b", "s-1", "Nadia", true);
  assert.equal(on.profile.isOnDuty, true);
  db.p4ops.bumpStaffDaily("g-4b", "s-1", { onlineMinutes: 45, validChats: 12, voiceMinutes: 20 });
  const kpi = db.p4ops.getStaffKpiSummary("g-4b", "s-1", 7);
  assert.equal(kpi.todayPresent, true);
  assert.equal(kpi.onlineMinutes, 45);
  assert.equal(kpi.validChats, 12);

  // Memo read receipt, Task, Kudos, Anon Curhat, Heatmap
  const memo = db.p4ops.createMemo({
    guildId: "g-4b",
    title: "SOP Baru",
    content: "Harap dibaca semua staff",
    authorId: "owner-1",
    authorName: "Owner",
  });
  const readMemo = db.p4ops.markMemoRead("g-4b", memo.id, "s-1")!;
  assert.deepEqual(readMemo.readBy, ["s-1"]);

  const task = db.p4ops.createTask({
    guildId: "g-4b",
    assigneeId: "s-1",
    assigneeName: "Nadia",
    creatorName: "Owner",
    title: "Siapkan event minggu ini",
  });
  db.p4ops.completeTask("g-4b", task.id);
  assert.equal(db.p4ops.listTasks("g-4b")[0]!.status, "done");

  assert.equal(db.p4ops.addKudos("g-4b", "s-2", "s-1", "Nadia", "Bantu member baru"), 1);
  assert.ok(db.p4ops.addStaffAnonFeedback("g-4b", "Jadwal rapat terlalu malam") > 0);

  db.p4ops.bumpHeatmap("g-4b", 21, 50, 0);
  const heat = db.p4ops.getHeatmap("g-4b");
  assert.equal(heat.length, 24);
  assert.equal(heat[21]!.memberMsgs, 50);

  // V2 Hub Payload check
  const hub = buildStaffHubPayload(cfg);
  assert.ok((hub.flags & 32768) !== 0, "Staff Hub must use Components V2");
});

test("Wave 4C & 4D: Open Recruitment voting/status & Partnership CRM + 2-Way Anon Aspirations", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-4cd-"));
  const db = new MerraDatabase(dir);
  const cfg = db.getGuildConfig("g-4cd");

  // Wave 4C Oprec
  const app = db.p4ops.createOprecApplication({
    guildId: "g-4cd",
    applicantId: "u-9",
    applicantName: "Bima",
    divisionId: "mod",
    divisionName: "Moderator",
    answers: [{ question: "Kenapa?", answer: "Suka merangkul komunitas" }],
  });
  const voted = db.p4ops.voteOprec("g-4cd", app.id, "rev-1", "up")!;
  assert.deepEqual(voted.votesUp, ["rev-1"]);
  const revCard = buildOprecReviewCard(cfg, voted, false) as { flags: number };
  assert.ok((revCard.flags & 32768) !== 0);
  assert.ok((buildOprecPanelPayload(cfg).flags & 32768) !== 0);

  // Wave 4D Partnership & Anon
  const p = db.p4ops.createPartner({
    guildId: "g-4cd",
    serverName: "Komunitas Indie",
    picUserId: "pic-1",
    picUsername: "Sari",
    inviteLink: "https://discord.gg/indie",
    tags: ["Gaming", "Santai"],
    status: "active",
  });
  assert.equal(db.p4ops.listPartners("g-4cd", "active").length, 1);
  assert.equal(p.serverName, "Komunitas Indie");
  assert.ok((buildPartnerHubPayload(cfg).flags & 32768) !== 0);

  const asp = db.p4ops.createAnonAspiration({
    guildId: "g-4cd",
    senderHash: "Anon #AB12",
    senderUserId: "secret-user-1",
    category: "Saran",
    text: "Tambahkan channel diskusi film dong!",
  });
  const replied = db.p4ops.appendAnonMessage("g-4cd", asp.id, {
    from: "humas",
    authorLabel: "Tim Humas",
    text: "Siap, kami catat ya!",
  })!;
  assert.equal(replied.messages.length, 2);
});

test("Wave 4E: Invite Tracker Regular/Left/Fake/Bonus, Campaigns & All Wave 4B-4E Commands", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-4e-"));
  const db = new MerraDatabase(dir);

  db.p4ops.recordInviteJoin({ guildId: "g-4e", memberId: "m-1", inviterId: "inv-1", inviteCode: "tiktok2027", isFake: false });
  db.p4ops.recordInviteJoin({ guildId: "g-4e", memberId: "m-2", inviterId: "inv-1", inviteCode: "tiktok2027", isFake: false });
  db.p4ops.recordInviteJoin({ guildId: "g-4e", memberId: "m-3", inviterId: "inv-1", inviteCode: "tiktok2027", isFake: true });
  db.p4ops.recordInviteLeave("g-4e", "m-2");
  db.p4ops.adjustInviteBonus("g-4e", "inv-1", 3);

  const stats = db.p4ops.getInviteStats("g-4e", "inv-1");
  assert.equal(stats.regular, 1);
  assert.equal(stats.left, 1);
  assert.equal(stats.fake, 1);
  assert.equal(stats.bonus, 3);
  assert.equal(stats.total, 4);

  const camps = db.p4ops.getCampaignBreakdown("g-4e");
  assert.equal(camps[0]!.code, "tiktok2027");
  assert.equal(camps[0]!.joins, 3);
  assert.equal(camps[0]!.active, 1);

  // Verify all Wave 4B-4E Discord slash commands pass length limits
  for (const mod of [stafftrackModule, recruitmentModule, partnershipModule, invitesModule]) {
    for (const cmd of mod.commands ?? []) {
      const json = cmd.data.toJSON();
      assert.ok(json.description.length <= 100, `/${json.name} description > 100 chars`);
    }
  }
});
