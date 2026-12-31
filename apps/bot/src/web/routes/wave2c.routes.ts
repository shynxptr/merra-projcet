import crypto from "node:crypto";
import { Hono } from "hono";
import type { SessionUser } from "../auth.js";
import type { RouteDeps } from "./types.js";
import { renderPassportBookPng } from "../../core/phase2-canvas.js";

export function registerWave2CMemberRoutes(
  memberApi: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db } = deps;

  // Tab "📝 Kirimanku" — User's own submissions (Memories, Playlist, Lore, Wishlist, Shoutouts)
  memberApi.get("/:guildId/my-submissions", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    return c.json({
      memories: db.p2.listMemories(guildId, { authorId: user.id }),
      tracks: db.p2.listPlaylistTracks(guildId, 100).filter((t) => t.authorId === user.id),
      lore: db.p2.listLoreTerms(guildId).filter((l) => l.authorId === user.id),
      wishlist: db.p2.listWishlistItems(guildId).filter((w) => w.authorId === user.id),
    });
  });

  // Wall of Memories submit & delete own
  memberApi.post("/:guildId/memories", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const caption = String(body.caption || "").trim();
    if (!caption) return c.json({ error: "Caption wajib diisi." }, 400);
    const imageUrl = String(body.imageUrl || "");
    const hash = imageUrl ? crypto.createHash("sha256").update(imageUrl).digest("hex") : undefined;
    const res = db.p2.createMemory({
      guildId,
      authorId: user.id,
      authorName: user.username,
      imageUrl,
      imageHash: hash,
      caption,
      eventTag: String(body.eventTag || "Umum"),
      status: "pending",
    });
    if (res.duplicate) return c.json({ error: "Foto kenangan ini sudah pernah dikirim." }, 409);
    return c.json({ ok: true, memory: res.memory });
  });

  memberApi.delete("/:guildId/memories/:id", (c) => {
    const guildId = c.req.param("guildId");
    const id = c.req.param("id");
    const user = c.get("user");
    return c.json({ ok: db.p2.deleteMemory(id, guildId, user.id) });
  });

  // Playlist submit, like & delete own
  memberApi.post("/:guildId/playlist", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const title = String(body.title || "").trim();
    const url = String(body.url || "").trim();
    if (!title || !url) return c.json({ error: "Judul dan link lagu wajib diisi." }, 400);
    const track = db.p2.addPlaylistTrack({
      guildId,
      authorId: user.id,
      authorName: user.username,
      url,
      title,
      artist: String(body.artist || "Unknown"),
      note: String(body.note || ""),
    });
    return c.json({ ok: true, track });
  });

  memberApi.post("/:guildId/playlist/:id/like", (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    const res = db.p2.toggleTrackLike(id, user.id);
    if (!res) return c.json({ error: "Lagu tidak ditemukan" }, 404);
    return c.json(res);
  });

  // Rak Rekomendasi submit & like
  memberApi.post("/:guildId/recs", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const title = String(body.title || "").trim();
    if (!title) return c.json({ error: "Judul rekomendasi wajib diisi." }, 400);
    const rec = db.p2.addRecommendation({
      guildId,
      authorId: user.id,
      authorName: user.username,
      category: String(body.category || "Film & Anime"),
      title,
      url: String(body.url || ""),
      note: String(body.note || ""),
    });
    return c.json({ ok: true, rec });
  });

  memberApi.post("/:guildId/recs/:id/like", (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    const res = db.p2.toggleRecLike(id, user.id);
    if (!res) return c.json({ error: "Item tidak ditemukan" }, 404);
    return c.json(res);
  });

  // Kamus Lore suggest
  memberApi.post("/:guildId/lore", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const term = String(body.term || "").trim();
    const definition = String(body.definition || "").trim();
    if (!term || !definition) return c.json({ error: "Istilah dan arti wajib diisi." }, 400);
    const item = db.p2.createLoreTerm({
      guildId,
      term,
      definition,
      authorId: user.id,
      authorName: user.username,
      status: "pending",
    });
    return c.json({ ok: true, item });
  });

  // Papan Terima Kasih (Shoutout)
  memberApi.post("/:guildId/shoutouts", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const toUserName = String(body.toUserName || "").trim();
    const message = String(body.message || "").trim();
    if (!toUserName || !message) return c.json({ error: "Nama penerima & pesan wajib diisi." }, 400);
    const cfg = db.getGuildConfig(guildId);
    const item = db.p2.createShoutout({
      guildId,
      fromUserId: user.id,
      fromUserName: user.username,
      toUserName,
      message,
      color: String(body.color || "#FEF08A"),
      status: cfg.phase2.community.shoutoutRequireApproval ? "pending" : "approved",
    });
    return c.json({ ok: true, item });
  });

  // Skill Directory
  memberApi.post("/:guildId/skills", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const tags = Array.isArray(body.tags) ? body.tags.map(String).filter(Boolean) : [];
    const entry = db.p2.upsertSkillEntry(guildId, user.id, user.username, tags, String(body.note || ""));
    return c.json({ ok: true, entry });
  });

  // Emoji & Sticker Wishlist
  memberApi.post("/:guildId/wishlist", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const name = String(body.name || "").trim();
    if (!name) return c.json({ error: "Nama emoji/stiker wajib diisi." }, 400);
    const res = db.p2.createWishlistItem({
      guildId,
      authorId: user.id,
      authorName: user.username,
      kind: body.kind === "sticker" ? "sticker" : "emoji",
      name,
      imageUrl: String(body.imageUrl || ""),
    });
    if (res.duplicate) return c.json({ error: "Nama emoji/stiker ini sudah ada di wishlist!" }, 409);
    return c.json({ ok: true, item: res.item });
  });

  memberApi.post("/:guildId/wishlist/:id/vote", (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    const res = db.p2.toggleWishlistVote(id, user.id);
    if (!res) return c.json({ error: "Wishlist tidak ditemukan" }, 404);
    return c.json(res);
  });

  // Event Passport
  memberApi.get("/:guildId/passport", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const claimed = db.p2.listUserPassportStamps(guildId, user.id);
    return c.json({
      stamps: cfg.phase2.community.passportStamps,
      milestones: cfg.phase2.community.passportMilestones,
      claimed,
    });
  });

  memberApi.post("/:guildId/passport/claim", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const stampId = String(body.stampId || "");
    const added = db.p2.claimPassportStamp(guildId, user.id, stampId);
    return c.json({ ok: true, added });
  });

  memberApi.get("/:guildId/passport/card.png", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const claimed = new Set(db.p2.listUserPassportStamps(guildId, user.id).map((x) => x.stampId));
    const png = await renderPassportBookPng({
      username: user.username,
      serverName: cfg.brand.serverName,
      stamps: cfg.phase2.community.passportStamps.map((s) => ({ emoji: s.emoji, name: s.name, claimed: claimed.has(s.id) })),
    });
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
  });
}

export function registerWave2CAdminRoutes(
  api: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db } = deps;

  api.get("/guilds/:guildId/community/pending", (c) => {
    const guildId = c.req.param("guildId");
    return c.json({
      memories: db.p2.listMemories(guildId, { status: "pending" }),
      lore: db.p2.listLoreTerms(guildId, "pending"),
      wishlist: db.p2.listWishlistItems(guildId).filter((w) => w.status === "pending"),
      shoutouts: db.p2.listShoutouts(guildId, { status: "pending" }),
    });
  });

  api.post("/guilds/:guildId/community/moderate", async (c) => {
    const guildId = c.req.param("guildId");
    const body = await c.req.json().catch(() => ({}));
    const kind = String(body.kind || "");
    const id = String(body.id || "");
    const status = body.status === "rejected" ? "rejected" : "approved";
    if (kind === "memory") db.p2.updateMemoryStatus(id, guildId, status);
    else if (kind === "lore") db.p2.updateLoreStatus(id, guildId, status);
    else if (kind === "wishlist") db.p2.updateWishlistStatus(id, guildId, status);
    return c.json({ ok: true });
  });

  api.post("/guilds/:guildId/playlist/:id/feature", (c) => {
    const guildId = c.req.param("guildId");
    const id = c.req.param("id");
    db.p2.setFeaturedTrack(guildId, id);
    return c.json({ ok: true });
  });

  api.post("/guilds/:guildId/timeline", async (c) => {
    const guildId = c.req.param("guildId");
    const body = await c.req.json().catch(() => ({}));
    const ev = db.p2.addTimelineEvent(
      guildId,
      String(body.eventDate || new Date().toISOString().slice(0, 10)),
      String(body.title || "Milestone Baru"),
      String(body.description || ""),
      body.kind === "event" ? "event" : body.kind === "anniversary" ? "anniversary" : "milestone"
    );
    return c.json({ ok: true, event: ev });
  });
}
