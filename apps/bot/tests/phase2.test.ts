import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MerraDatabase } from "../src/core/database.js";
import { renderServerCheatSheetPng } from "../src/modules/guide/index.js";
import { parseDurationMs, isWithinHourWindow } from "../src/core/phase2-helpers.js";
import { STUDIO_BLUEPRINT_PRESETS } from "@merra/shared";

function makeTempDb(): { db: MerraDatabase; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-p2-test-"));
  const dbPath = path.join(dir, "test.sqlite");
  const db = new MerraDatabase(dbPath);
  return {
    db,
    cleanup: () => {
      db.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

test("Phase2 Wave 2A: Default config & 4 Studio Blueprint Presets exist", () => {
  const { db, cleanup } = makeTempDb();
  try {
    const cfg = db.getGuildConfig("guild-1");
    assert.equal(cfg.modules["rolehub"]?.enabled, true);
    assert.equal(cfg.phase2.tickets.categories.length >= 2, true);
    assert.equal(STUDIO_BLUEPRINT_PRESETS.length, 4);
  } finally {
    cleanup();
  }
});

test("Phase2 Wave 2A: Ticket lifecycle, transcript, rating, share link & demo seed/clear", () => {
  const { db, cleanup } = makeTempDb();
  try {
    const t = db.p2.createTicket({
      guildId: "g-1",
      categoryId: "cat-general",
      channelId: "ch-100",
      ownerId: "u-1",
      ownerName: "Alice",
    });
    assert.equal(t.ticketNumber, 1);
    assert.equal(t.status, "open");

    db.p2.addTicketMessage({
      ticketId: t.id,
      guildId: "g-1",
      authorId: "u-1",
      authorName: "Alice",
      authorAvatar: null,
      isStaff: false,
      content: "Halo, butuh bantuan role!",
      attachments: [],
    });

    db.p2.updateTicket(t.id, {
      status: "closed",
      labels: ["Role", "Selesai"],
      rating: 5,
      ratingComment: "Keren!",
      closedAt: new Date().toISOString(),
    });

    const fetched = db.p2.getTicket(t.id)!;
    assert.equal(fetched.status, "closed");
    assert.equal(fetched.rating, 5);
    assert.deepEqual(fetched.labels, ["Role", "Selesai"]);
    assert.equal(db.p2.listTicketMessages(t.id).length, 1);

    const share = db.p2.createTicketShareLink(t.id, "g-1", "staff-1", 24);
    const valid = db.p2.getTicketShareLink(share.token);
    assert.equal(valid?.ticketId, t.id);

    // Demo seeder & 1-click clearer
    const seeded = db.p2.seedDemoData("g-demo");
    assert.equal(seeded.seeded, true);
    assert.equal(db.p2.listTickets("g-demo").length, 1);
    const removed = db.p2.clearDemoData("g-demo");
    assert.ok(removed > 0);
    assert.equal(db.p2.listTickets("g-demo").length, 0);
  } finally {
    cleanup();
  }
});

test("Phase2 Wave 2A: AFK/Hiatus notes, Member Prefs fallback inbox, Guide analytics & Cheat Sheet PNG", async () => {
  const { db, cleanup } = makeTempDb();
  try {
    db.p2.setAfk("g-1", "u-2", "hiatus", "Ujian semester");
    db.p2.addHiatusNote("g-1", "u-2", "u-3", "Budi", "Semangat ujiannya!");
    const afk = db.p2.getAfk("g-1", "u-2")!;
    assert.equal(afk.mode, "hiatus");
    assert.equal(afk.leftMessages.length, 1);

    db.p2.pushFallbackMessage("g-1", "u-2", "Pengingat", "Jangan lupa minum air!");
    const prefs = db.p2.getMemberPrefs("g-1", "u-2");
    assert.equal(prefs.fallbackInbox.length, 1);
    assert.equal(prefs.fallbackInbox[0].read, false);
    db.p2.markFallbackInboxRead("g-1", "u-2");
    assert.equal(db.p2.getMemberPrefs("g-1", "u-2").fallbackInbox[0].read, true);

    db.p2.recordGuideEvent("g-1", "faq-1", "views");
    db.p2.recordGuideEvent("g-1", "faq-1", "helpful_yes");
    const stats = db.p2.listGuideAnalytics("g-1");
    assert.equal(stats[0].views, 1);
    assert.equal(stats[0].helpfulYes, 1);

    assert.equal(parseDurationMs("30m"), 30 * 60_000);
    assert.equal(parseDurationMs("2d"), 2 * 86400_000);
    assert.equal(typeof isWithinHourWindow(23, 7, "Asia/Jakarta"), "boolean");
    assert.equal(isWithinHourWindow(0, 24, "Asia/Jakarta"), true);

    const cfg = db.getGuildConfig("g-1");
    const png = await renderServerCheatSheetPng(cfg);
    assert.ok(png.length > 1000);
    assert.equal(png[0], 0x89); // PNG magic byte
  } finally {
    cleanup();
  }
});

test("Phase2 Wave 2B: Profiles, Guestbook, Duo, Booster, Nick History, Time Capsules, Quotes & Canvas Cards", async () => {
  const { db, cleanup } = makeTempDb();
  const {
    renderProfileCardPng,
    renderMemberIdCardPng,
    renderDuoCardPng,
    renderTwibbonPng,
    renderQuoteCardPng,
    renderGreetingCardPng,
    renderTimeCapsuleCardPng,
  } = await import("../src/core/phase2-canvas.js");
  try {
    const cfg = db.getGuildConfig("g-2b");
    const prof = db.p2.upsertProfile({
      guildId: "g-2b",
      userId: "u-10",
      username: "naya",
      displayName: "Naya",
      bio: "Illustrator & coffee lover",
      introAnswers: { Panggilan: "Naya", Hobi: "Gambar" },
      selectedBadges: ["badge-og"],
      customSignature: "Stay cozy ✦",
    });
    assert.equal(prof.memberNumber, 1);

    const gb = db.p2.addGuestbookEntry({
      guildId: "g-2b",
      targetUserId: "u-10",
      authorId: "u-11",
      authorName: "Raka",
      message: "Keren banget profilnya!",
    });
    db.p2.updateGuestbookEntry(gb.id, "u-10", { liked: true, ownerReply: "Makasih Raka!" });
    const entries = db.p2.listGuestbookEntries("g-2b", "u-10");
    assert.equal(entries[0].liked, true);
    assert.equal(entries[0].ownerReply, "Makasih Raka!");

    const duo = db.p2.createDuoInvite("g-2b", "u-10", "Naya", "u-11", "Raka", "Partner Gambar");
    assert.equal(db.p2.acceptDuoInvite(duo.id, "u-11"), true);
    assert.equal(db.p2.getUserDuo("g-2b", "u-10")?.status, "active");

    const boost = db.p2.upsertBoosterRole({
      guildId: "g-2b",
      userId: "u-10",
      roleName: "✦ Lavender",
      colorPrimary: "#C084FC",
      colorSecondary: "#F9A8D4",
      autoReactEmoji: "🌸",
    });
    assert.equal(boost.autoReactEmoji, "🌸");

    const nh = db.p2.pushNickHistory("g-2b", "u-10", "Naya", "✦ Naya ✦");
    assert.equal(nh.originalNick, "Naya");
    assert.equal(nh.history[0], "✦ Naya ✦");

    const cap = db.p2.createTimeCapsule("g-2b", "u-10", "Naya", "Halo Naya masa depan!", new Date(Date.now() - 1000).toISOString());
    assert.equal(db.p2.listDueCapsules(new Date().toISOString()).length, 1);
    db.p2.markCapsuleDelivered(cap.id);
    assert.equal(db.p2.listDueCapsules(new Date().toISOString()).length, 0);

    db.p2.createQuote({
      guildId: "g-2b",
      authorId: "u-10",
      authorName: "Naya",
      content: "Ngopi dulu baru gambar!",
      quotedById: "u-11",
      quotedByName: "Raka",
    });
    assert.equal(db.p2.listQuotes("g-2b").length, 1);

    // Verify all 7 Canvas renderers produce valid PNGs
    const imgs = await Promise.all([
      renderProfileCardPng({ config: cfg, displayName: "Naya", username: "naya", memberNumber: 1, bio: prof.bio, introAnswers: prof.introAnswers, badges: ["⭐ OG"], isIntroMode: true }),
      renderMemberIdCardPng({ config: cfg, displayName: "Naya", username: "naya", memberNumber: 1, joinedAt: prof.joinedAt, statusBadge: "💎 Booster" }),
      renderDuoCardPng({ serverName: "Merra", userAName: "Naya", userBName: "Raka", caption: "Partner", sinceDate: prof.joinedAt }),
      renderTwibbonPng({ displayName: "Naya", frameName: "Anniversary Frame", primaryColor: "#7C83FD", secondaryColor: "#34D399" }),
      renderQuoteCardPng({ authorName: "Naya", quote: "Ngopi dulu baru gambar!", serverName: "Merra" }),
      renderGreetingCardPng({ title: "Selamat Ultah!", recipientName: "Naya", senderName: "Raka", message: "Panjang umur!", sticker: "🎂", accentColor: "#F472B6", serverName: "Merra" }),
      renderTimeCapsuleCardPng({ username: "Naya", message: "Halo masa depan!", createdAt: prof.joinedAt, deliveredAt: new Date().toISOString(), serverName: "Merra" }),
    ]);
    for (const buf of imgs) {
      assert.ok(buf.length > 1000);
      assert.equal(buf[0], 0x89);
    }
  } finally {
    cleanup();
  }
});

test("Phase2 Wave 2C: Giveaways, Showcase, Passport, Memories anti-dup, Playlist, Lore, Wishlist & Canvas/SVG", async () => {
  const { db, cleanup } = makeTempDb();
  const {
    renderGiveawayWinnerBannerPng,
    renderPassportBookPng,
    renderVinylTrackCardPng,
    renderPersonalInviteCardPng,
    renderLiveServerWidgetPng,
    renderMiniPillBadgeSvg,
  } = await import("../src/core/phase2-canvas.js");
  try {
    const gw = db.p2.createGiveaway({
      guildId: "g-2c",
      channelId: "ch-gw",
      hostId: "u-host",
      prize: "Discord Nitro 1 Bulan",
      winnersCount: 1,
      boosterBonus: 2,
      endsAt: new Date(Date.now() + 60_000).toISOString(),
    });
    assert.equal(db.p2.joinGiveaway(gw.id, "u-1", 1).joined, true);
    assert.equal(db.p2.joinGiveaway(gw.id, "u-2", 2).joined, true);
    const drawn = db.p2.drawGiveawayWinners(gw.id);
    assert.equal(drawn.winnerIds.length, 1);
    assert.equal(drawn.totalParticipants, 2);
    assert.equal(drawn.totalTickets, 3);
    assert.equal(db.p2.claimGiveawayPrize(gw.id, drawn.winnerIds[0]), true);

    // Showcase
    const shw = db.p2.createShowcasePost({
      guildId: "g-2c",
      channelId: "ch-show",
      messageId: "m-1",
      authorId: "u-1",
      authorName: "Naya",
      title: "Ilustrasi Senja",
      category: "Ilustrasi",
    });
    assert.equal(db.p2.toggleShowcaseLike(shw.id, "u-2")?.count, 1);

    // Passport
    assert.equal(db.p2.claimPassportStamp("g-2c", "u-1", "stamp-1"), true);
    assert.equal(db.p2.claimPassportStamp("g-2c", "u-1", "stamp-1"), false);

    // Memories anti-duplicate
    assert.equal(db.p2.createMemory({ guildId: "g-2c", authorId: "u-1", authorName: "Naya", imageUrl: "https://ex.com/a.png", imageHash: "hash-abc", caption: "Nobar!" }).ok, true);
    assert.equal(db.p2.createMemory({ guildId: "g-2c", authorId: "u-2", authorName: "Raka", imageUrl: "https://ex.com/a.png", imageHash: "hash-abc", caption: "Duplikat" }).duplicate, true);

    // Playlist, Lore, Shoutout, Skills, Wishlist anti-duplicate
    const trk = db.p2.addPlaylistTrack({ guildId: "g-2c", authorId: "u-1", authorName: "Naya", url: "https://open.spotify.com/track/1", title: "Lofi Night", artist: "Merra" });
    assert.equal(db.p2.toggleTrackLike(trk.id, "u-2")?.count, 1);
    db.p2.setFeaturedTrack("g-2c", trk.id);
    assert.equal(db.p2.listPlaylistTracks("g-2c")[0].isFeaturedWeek, true);

    db.p2.createLoreTerm({ guildId: "g-2c", term: "Wacana Jam 10", definition: "Janji tidur", authorId: "u-1", authorName: "Naya", status: "approved" });
    assert.equal(db.p2.listLoreTerms("g-2c", "approved", "wacana").length, 1);

    assert.equal(db.p2.createWishlistItem({ guildId: "g-2c", authorId: "u-1", authorName: "Naya", kind: "emoji", name: "kucing_ngopi", imageUrl: "" }).ok, true);
    assert.equal(db.p2.createWishlistItem({ guildId: "g-2c", authorId: "u-2", authorName: "Raka", kind: "emoji", name: "kucing_ngopi", imageUrl: "" }).duplicate, true);

    // Wave 2C Canvas & SVG
    const pngs = await Promise.all([
      renderGiveawayWinnerBannerPng({ prize: "Nitro", winners: ["Naya"], serverName: "Merra", totalParticipants: 2 }),
      renderPassportBookPng({ username: "Naya", serverName: "Merra", stamps: [{ emoji: "🎉", name: "Nobar", claimed: true }] }),
      renderVinylTrackCardPng({ title: "Lofi Night", artist: "Merra", recommendedBy: "Naya", serverName: "Merra" }),
      renderPersonalInviteCardPng({ inviterName: "Naya", serverName: "Merra", tagline: "Komunitas santai!", memberCount: 120 }),
      renderLiveServerWidgetPng({ serverName: "Merra", onlineCount: 42, memberCount: 120 }),
    ]);
    for (const buf of pngs) {
      assert.ok(buf.length > 1000);
      assert.equal(buf[0], 0x89);
    }
    const svg = renderMiniPillBadgeSvg("Merra", 42);
    assert.ok(svg.startsWith("<svg"));
  } finally {
    cleanup();
  }
});

test("Phase2 Wave 2D: Unified Admin Inbox drafts, Countdown reminders & Community Pulse Check", () => {
  const { db, cleanup } = makeTempDb();
  try {
    const drf = db.p2.createInboxDraft({
      guildId: "g-2d",
      kind: "spotlight",
      title: "Member Spotlight: Naya",
      summary: "Draft mingguan",
    });
    assert.equal(drf.status, "pending");
    assert.equal(db.p2.listUnremindedPendingDrafts().length, 1);
    db.p2.markInboxDraftReminded(drf.id);
    assert.equal(db.p2.listUnremindedPendingDrafts().length, 0);
    db.p2.updateInboxDraftStatus(drf.id, "g-2d", "published");
    assert.equal(db.p2.getInboxDraft(drf.id)?.status, "published");

    assert.equal(db.p2.subscribeCountdown("g-2d", "cd-1", "u-1"), true);
    assert.equal(db.p2.subscribeCountdown("g-2d", "cd-1", "u-1"), false);
    db.p2.markCountdownNotified("g-2d", "cd-1", "u-1");
    assert.equal(db.p2.listCountdownSubscribers("g-2d", "cd-1")[0].notified, true);

    db.p2.castPulseVote("g-2d", "pulse-1", "u-1", "great");
    db.p2.castPulseVote("g-2d", "pulse-1", "u-2", "great");
    db.p2.castPulseVote("g-2d", "pulse-1", "u-3", "cozy");
    const summary = db.p2.getPulseSummary("g-2d", "pulse-1");
    assert.equal(summary.total, 3);
    assert.equal(summary.counts.great, 2);
    assert.equal(summary.counts.cozy, 1);
  } finally {
    cleanup();
  }
});
