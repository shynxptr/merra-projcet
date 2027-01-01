import { Hono } from "hono";
import type { SessionUser } from "../auth.js";
import type { RouteDeps } from "./types.js";
import {
  enqueueTrackInSession,
  getMusicEngine,
  getOrCreateMusicSession,
  skipTrackInSession,
} from "../../modules/music/index.js";
import { renderNowPlayingCardPng } from "../../core/phase3-canvas.js";
import { findSongLyrics } from "../../modules/music/lyrics.js";

export function registerWave3CMemberRoutes(
  memberApi: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db, bot } = deps;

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

  // Web Queue Remote Control (wired to live DisTube v5 Audio Engine)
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
    const engine = getMusicEngine();

    if (action === "enqueue") {
      const query = String(body.query || "").trim();
      if (!query) return c.json({ error: "Judul atau link lagu wajib diisi." }, 400);
      const guild = bot.client.guilds.cache.get(guildId);
      const member = guild ? await guild.members.fetch(user.id).catch(() => null) : null;
      const vc =
        member?.voice?.channel ??
        (guild && session.voiceChannelId
          ? ((await guild.channels.fetch(session.voiceChannelId).catch(() => null)) as any)
          : null);

      if (engine && vc?.isVoiceBased?.()) {
        const played = await engine.play({
          voiceChannel: vc,
          member: member ?? undefined,
          query,
          volume: prefs.defaultVolume ?? cfg.phase3.music.defaultVolume,
          radioName: prefs.radioName || cfg.phase3.music.defaultRadioName,
          accentColor: prefs.accentColor || cfg.brand.primaryColor,
        });
        if (!played.ok) return c.json({ error: played.error || "Gagal memutar lagu." }, 400);
        const track = session.current ?? session.queue[session.queue.length - 1];
        if (track) {
          db.p3.recordTrackPlay(guildId, user.id, user.username, track.title, track.url, track.durationSec);
        }
        return c.json({ ok: true, session });
      }

      // Offline / Demo fallback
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
    if (action === "toggle") {
      if (engine) engine.togglePause(guildId);
      else session.paused = !session.paused;
    } else if (action === "skip") {
      if (engine) await engine.skip(guildId);
      else skipTrackInSession(guildId);
    } else if (action === "previous") {
      if (engine) await engine.previous(guildId);
    } else if (action === "shuffle") {
      if (engine) await engine.shuffle(guildId);
    } else if (action === "autoplay") {
      if (engine) engine.toggleAutoplay(guildId);
      else session.autoplay = !session.autoplay;
    } else if (action === "clear") {
      if (engine) engine.clearQueue(guildId);
      else session.queue = [];
    } else if (action === "sleep") {
      const minutes = Math.max(0, Math.min(720, Number(body.minutes) || 0));
      if (engine) engine.setSleepTimer(guildId, minutes);
    } else if (action === "stop") {
      if (engine) await engine.stop(guildId);
      else {
        session.current = null;
        session.queue = [];
        session.paused = false;
      }
    } else if (action === "loop") {
      if (engine) engine.cycleLoop(guildId);
      else session.loopMode = session.loopMode === "off" ? "track" : session.loopMode === "track" ? "queue" : "off";
    } else if (action === "247") {
      session.is247 = !session.is247;
    } else if (action === "volume") {
      if (engine) engine.setVolume(guildId, Number(body.volume) || 80);
      else session.volume = Math.min(150, Math.max(1, Number(body.volume) || 80));
    } else if (action === "filter") {
      const f = String(body.filter || "off");
      if (engine) engine.setFilter(guildId, f);
      else session.filter = f;
    }

    return c.json({ ok: true, session });
  });

  memberApi.get("/:guildId/music/lyrics", async (c) => {
    const guildId = c.req.param("guildId");
    const s = getOrCreateMusicSession(guildId);
    const q = c.req.query("q")?.trim() || s.current?.title || "";
    if (!q) return c.json({ error: "Tidak ada lagu aktif." }, 404);
    const found = await findSongLyrics(q, c.req.query("q") ? "" : s.current?.author);
    if (!found) return c.json({ error: "Lirik tidak ditemukan di LRCLIB." }, 404);
    return c.json({ ok: true, lyrics: found });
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
