import { Hono } from "hono";
import type { SessionUser } from "../auth.js";
import type { RouteDeps } from "./types.js";
import { enqueueTrackInSession, getOrCreateMusicSession, skipTrackInSession } from "../../modules/music/index.js";
import { renderNowPlayingCardPng } from "../../core/phase3-canvas.js";

export function registerWave3CMemberRoutes(
  memberApi: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db } = deps;

  // Full Music State + Free User Personal Prefs (Personal Prefix, Trigger, Radio Name, Volume, Accent, Banner)
  memberApi.get("/:guildId/music/state", (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const cfg = db.getGuildConfig(guildId);
    const session = getOrCreateMusicSession(guildId, {
      volume: cfg.phase3.music.defaultVolume,
      radioName: cfg.phase3.music.defaultRadioName,
      accentColor: cfg.brand.primaryColor,
    });
    return c.json({
      session,
      serverDefaultPrefix: cfg.phase3.music.defaultPrefix,
      prefs: db.p3.getMusicUserPrefs(guildId, user.id),
      favorites: db.p3.listMusicFavorites(guildId, user.id),
      playlists: db.p3.listMusicPlaylists(guildId, user.id),
      history: db.p3.listMusicHistory(guildId, 15),
    });
  });

  // Update 100% Free Personal Prefix, Custom Profile Trigger, Radio Name, Volume, Accent & Banner
  memberApi.put("/:guildId/music/prefs", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const prefs = db.p3.upsertMusicUserPrefs(guildId, user.id, {
      personalPrefix: body.personalPrefix !== undefined ? (String(body.personalPrefix).trim().slice(0, 8) || null) : undefined,
      profileTrigger:
        body.profileTrigger !== undefined
          ? (String(body.profileTrigger).trim().toLowerCase().replace(/[^a-z0-9_!-]/g, "").slice(0, 24) || null)
          : undefined,
      radioName: body.radioName !== undefined ? (String(body.radioName).trim().slice(0, 32) || null) : undefined,
      defaultVolume:
        body.defaultVolume !== undefined && body.defaultVolume !== null
          ? Math.min(150, Math.max(1, Number(body.defaultVolume) || 80))
          : undefined,
      accentColor:
        body.accentColor !== undefined
          ? (/^#[0-9a-fA-F]{6}$/.test(String(body.accentColor)) ? String(body.accentColor) : null)
          : undefined,
      bannerUrl: body.bannerUrl !== undefined ? (String(body.bannerUrl).trim() || null) : undefined,
    });
    return c.json({ ok: true, prefs });
  });

  // Web Queue Remote Control
  memberApi.post("/:guildId/music/control", async (c) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user");
    const body = await c.req.json().catch(() => ({}));
    const action = String(body.action || "");
    const cfg = db.getGuildConfig(guildId);
    const prefs = db.p3.getMusicUserPrefs(guildId, user.id);
    const session = getOrCreateMusicSession(guildId, {
      volume: prefs.defaultVolume ?? cfg.phase3.music.defaultVolume,
      radioName: prefs.radioName || cfg.phase3.music.defaultRadioName,
      accentColor: prefs.accentColor || cfg.brand.primaryColor,
    });

    if (action === "enqueue") {
      const query = String(body.query || "").trim();
      if (!query) return c.json({ error: "Judul atau link lagu wajib diisi." }, 400);
      const isUrl = /^https?:\/\//i.test(query);
      const res = enqueueTrackInSession(
        guildId,
        {
          title: isUrl ? query.slice(0, 80) : query,
          author: isUrl ? "Direct Link" : "Web Queue Request",
          url: isUrl ? query : `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
          durationSec: 210,
          requesterId: user.id,
          requesterName: user.username,
        },
        {
          volume: prefs.defaultVolume ?? cfg.phase3.music.defaultVolume,
          radioName: prefs.radioName || cfg.phase3.music.defaultRadioName,
          accentColor: prefs.accentColor || cfg.brand.primaryColor,
        }
      );
      db.p3.recordTrackPlay(guildId, user.id, user.username, res.track.title, res.track.url, res.track.durationSec);
      return c.json({ ok: true, session: res.session });
    }
    if (action === "toggle") session.paused = !session.paused;
    else if (action === "skip") skipTrackInSession(guildId);
    else if (action === "stop") {
      session.current = null;
      session.queue = [];
      session.paused = false;
    } else if (action === "loop") {
      session.loopMode = session.loopMode === "off" ? "track" : session.loopMode === "track" ? "queue" : "off";
    } else if (action === "247") {
      session.is247 = !session.is247;
    } else if (action === "volume") {
      session.volume = Math.min(150, Math.max(1, Number(body.volume) || 80));
    }

    return c.json({ ok: true, session });
  });

  memberApi.get("/:guildId/music/nowplaying.png", async (c) => {
    const guildId = c.req.param("guildId");
    const s = getOrCreateMusicSession(guildId);
    const png = await renderNowPlayingCardPng({
      title: s.current?.title || "Tidak ada lagu yang diputar",
      author: s.current?.author || "Tambahkan lagu lewat /play atau Web Queue",
      duration: s.current ? `${Math.floor(s.current.durationSec / 60)}:${String(s.current.durationSec % 60).padStart(2, "0")}` : "0:00",
      requester: s.current?.requesterName || "—",
      radioName: s.radioName,
      accentColor: s.accentColor,
      volume: s.volume,
      loopMode: s.loopMode,
      is247: s.is247,
    });
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
  });
}
