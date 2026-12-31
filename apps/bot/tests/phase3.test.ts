import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MerraDatabase } from "../src/core/database.js";
import { buildTempVoiceInterfacePayload, checkRenameRateLimit } from "../src/modules/tempvoice/index.js";

function makeTempDb(): { db: MerraDatabase; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-p3-test-"));
  const db = new MerraDatabase(dir);
  return {
    db,
    cleanup: () => {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test("Phase3 Wave 3A: TempVoice CRUD, 15-button 3x5 interface & rename rate-limit", () => {
  const { db, cleanup } = makeTempDb();
  try {
    const cfg = db.getGuildConfig("g-3a");
    assert.equal(cfg.phase3.tempvoice.emptyGraceSeconds, 15);
    const payload = buildTempVoiceInterfacePayload(cfg);
    assert.ok((payload.flags & 32768) !== 0, "TempVoice panel must use MessageFlags.IsComponentsV2");
    const containerJson = payload.components[0].toJSON() as { components: Array<{ type: number; components?: unknown[] }> };
    const actionRows = containerJson.components.filter((c) => c.type === 1);
    assert.equal(actionRows.length, 3); // 3 rows x 5 buttons = 15 buttons
    assert.equal(actionRows[0].components?.length, 5);
    assert.equal(actionRows[1].components?.length, 5);
    assert.equal(actionRows[2].components?.length, 5);

    const rec = db.p3.upsertTempVoice({
      channelId: "vc-100",
      guildId: "g-3a",
      hubId: "hub-1",
      ownerId: "u-owner",
      waitingRoomId: "vc-wr-100",
      locked: true,
      trusted: ["u-friend"],
    });
    assert.equal(rec.locked, true);
    assert.equal(db.p3.getTempVoiceByWaitingRoom("vc-wr-100")?.channelId, "vc-100");
    assert.equal(db.p3.deleteTempVoice("vc-100"), true);

    assert.equal(checkRenameRateLimit("vc-rl-test").allowed, true);
  } finally {
    cleanup();
  }
});

test("Phase3 Wave 3B: 3-Track Leveling, Daily & Voice Pair Streaks, Level Points Transfer, Role Shop & Canvas", async () => {
  const { db, cleanup } = makeTempDb();
  const { renderRankCardPng, renderLevelUpBannerPng } = await import("../src/core/phase3-canvas.js");
  try {
    const r1 = db.p3.addXp({ guildId: "g-3b", userId: "u-1", username: "Naya", track: "chat", amount: 500 });
    assert.equal(r1.leveledUp, true);
    assert.ok(r1.user.chatLevel >= 2);
    assert.equal(r1.user.dailyStreak, 1);
    assert.ok(r1.user.levelPoints >= 2);

    const r2 = db.p3.addXp({ guildId: "g-3b", userId: "u-1", username: "Naya", track: "voice", amount: 450, voiceMinutesDelta: 75 });
    assert.ok(r2.user.voiceLevel >= 2);
    assert.ok(r2.user.overallLevel >= 2);

    // Voice Pair Streak
    const pair = db.p3.recordVoicePairSession("g-3b", { id: "u-1", name: "Naya" }, { id: "u-2", name: "Raka" }, 15);
    assert.equal(pair?.streakDays, 1);
    assert.equal(pair?.totalMinutes, 15);

    // Transfer Level Points
    db.p3.adjustLevelPoints("g-3b", "u-1", 50, "Naya");
    const tx = db.p3.transferLevelPoints("g-3b", "u-1", "Naya", "u-2", "Raka", 20);
    assert.equal(tx.ok, true);
    assert.equal(tx.receiverBalance, 20);

    // Role Shop Custom Role + Expiry
    const cr = db.p3.upsertRoleShopCustomRole({
      guildId: "g-3b",
      userId: "u-1",
      username: "Naya",
      roleName: "✦ Starlight",
      colorPrimary: "#C084FC",
      colorSecondary: "#F9A8D4",
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    assert.equal(cr.roleName, "✦ Starlight");
    assert.equal(db.p3.listExpiredRoleShopRoles(new Date().toISOString()).length, 1);
    db.p3.deactivateRoleShopRole("g-3b", "u-1");
    assert.equal(db.p3.listExpiredRoleShopRoles(new Date().toISOString()).length, 0);

    // Canvas Rank Card & Level-Up Banner PNGs
    const rankPng = await renderRankCardPng({
      username: "Naya",
      rank: 1,
      overallLevel: r2.user.overallLevel,
      chatLevel: r2.user.chatLevel,
      chatXp: r2.user.chatProgress.currentXp,
      chatNeeded: r2.user.chatProgress.neededXp,
      voiceLevel: r2.user.voiceLevel,
      voiceXp: r2.user.voiceProgress.currentXp,
      voiceNeeded: r2.user.voiceProgress.neededXp,
      dailyStreak: 5,
      levelPoints: 40,
      serverName: "Merra",
    });
    const lvlPng = await renderLevelUpBannerPng({
      username: "Naya",
      track: "chat",
      newLevel: 3,
      overallLevel: 2,
      pointsGained: 1,
    });
    assert.equal(rankPng[0], 0x89);
    assert.equal(lvlPng[0], 0x89);
  } finally {
    cleanup();
  }
});

test("Phase3 Wave 3C: Free Music Queue, Personal Prefix, Custom Profile Trigger, Unified Card & Now Playing PNG", async () => {
  const { db, cleanup } = makeTempDb();
  const { enqueueTrackInSession, skipTrackInSession } = await import("../src/modules/music/index.js");
  const { renderProfileCardPng } = await import("../src/core/phase2-canvas.js");
  const { renderNowPlayingCardPng } = await import("../src/core/phase3-canvas.js");
  try {
    const cfg = db.getGuildConfig("g-3c");
    const prefs = db.p3.upsertMusicUserPrefs("g-3c", "u-1", {
      personalPrefix: "z!",
      profileTrigger: "julstress",
      radioName: "Naya FM",
      defaultVolume: 110,
      accentColor: "#38BDF8",
    });
    assert.equal(prefs.personalPrefix, "z!");
    assert.equal(db.p3.findUserByProfileTrigger("g-3c", "JULSTRESS"), "u-1");

    const enq1 = enqueueTrackInSession("g-3c", {
      title: "Midnight Lo-Fi",
      author: "Merra",
      url: "https://example.com/1",
      durationSec: 180,
      requesterId: "u-1",
      requesterName: "Naya",
    }, { radioName: prefs.radioName!, accentColor: prefs.accentColor!, volume: prefs.defaultVolume! });
    assert.equal(enq1.startedNow, true);
    assert.equal(enq1.session.radioName, "Naya FM");

    enqueueTrackInSession("g-3c", {
      title: "Rainy Tokyo",
      author: "Merra",
      url: "https://example.com/2",
      durationSec: 200,
      requesterId: "u-1",
      requesterName: "Naya",
    });
    const skipped = skipTrackInSession("g-3c");
    assert.equal(skipped.next?.title, "Rainy Tokyo");

    db.p3.recordTrackPlay("g-3c", "u-1", "Naya", "Midnight Lo-Fi", "https://example.com/1", 180);
    assert.equal(db.p3.getMusicUserPrefs("g-3c", "u-1").songsPlayed, 1);

    const unifiedPng = await renderProfileCardPng({
      config: cfg,
      displayName: "Naya",
      username: "naya",
      memberNumber: 7,
      bio: "Ngopi sambil dengerin Lo-Fi",
      introAnswers: { Hobi: "Musik & Gambar" },
      badges: ["⭐ OG"],
      headerAccent: "#38BDF8",
      radioName: "Naya FM",
      levelSummary: { overallLevel: 12, chatLevel: 10, voiceLevel: 14, dailyStreak: 7 },
      musicStats: { songsPlayed: 25, listenMinutes: 90 },
    });
    const npPng = await renderNowPlayingCardPng({
      title: "Midnight Lo-Fi",
      author: "Merra",
      duration: "3:00",
      requester: "Naya",
      radioName: "Naya FM",
      accentColor: "#38BDF8",
      volume: 110,
      loopMode: "off",
      is247: true,
    });
    assert.equal(unifiedPng[0], 0x89);
    assert.equal(npPng[0], 0x89);
  } finally {
    cleanup();
  }
});
