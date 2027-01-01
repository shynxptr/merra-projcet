import fs from "node:fs";
import { createRequire } from "node:module";
import {
  Events,
  Routes,
  type Client,
  type GuildMember,
  type GuildTextBasedChannel,
  type VoiceBasedChannel,
} from "discord.js";
import { DisTube, Events as DisTubeEvents, RepeatMode, type Queue, type Song } from "distube";
import { SpotifyPlugin } from "@distube/spotify";
import { SoundCloudPlugin } from "@distube/soundcloud";
import { DirectLinkPlugin } from "@distube/direct-link";
import { YtDlpPlugin } from "@distube/yt-dlp";
import type { ScopedLogger } from "../../core/logger.js";
import type { GuildMusicSession, QueuedTrack } from "./index.js";
import { MerraYouTubePlugin, StreamRelay } from "./relay.js";
import { MusicSessionStore, type SavedMusicSession } from "./session.js";
import { getYtDlpVersion } from "./ytdlp.js";

const require = createRequire(import.meta.url);

function resolveFfmpegPath(): string {
  if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  try {
    const bundled = require("ffmpeg-static") as string | null;
    if (bundled && fs.existsSync(bundled)) return bundled;
  } catch {
    // fallback to system ffmpeg
  }
  return "ffmpeg";
}

export function describeMusicError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || "Gagal memutar audio.");
  if (/Sign in to confirm|bot|po_token/i.test(raw)) {
    return "YouTube meminta verifikasi bot. Isi `YOUTUBE_PO_TOKEN` atau `YOUTUBE_COOKIES` di `.env` (atau gunakan link Spotify/SoundCloud).";
  }
  if (/Private video|Video unavailable|deleted/i.test(raw)) {
    return "Video bersifat privat, terhapus, atau dibatasi wilayah.";
  }
  if (/ENOENT|not found/i.test(raw)) {
    return "Binary `yt-dlp` atau `ffmpeg` belum terpasang. Jalankan `npm run install:ytdlp`!";
  }
  return raw.slice(0, 260);
}

function songToQueuedTrack(song: Song): QueuedTrack {
  return {
    id: song.id || `dt-${Date.now().toString(36)}`,
    title: song.name || "Unknown Track",
    author: song.uploader?.name || "Audio Stream",
    url: song.url || "",
    durationSec: Number(song.duration || 0),
    requesterId: song.user?.id || "",
    requesterName: song.user?.username || "Member",
  };
}

export class MerraMusicEngine {
  public readonly distube: DisTube;
  public readonly relay: StreamRelay;
  private readonly client: Client;
  private readonly getSession: (guildId: string) => GuildMusicSession;
  private readonly listAllSessions: () => GuildMusicSession[];
  private readonly logger: ScopedLogger;
  private readonly sessionStore: MusicSessionStore;
  private readonly sleepTimers = new Map<string, { timer: NodeJS.Timeout; endsAt: number }>();
  private readonly voiceStatusEnabled = new Map<string, boolean>();
  private saveInterval: NodeJS.Timeout | null = null;

  constructor(opts: {
    client: Client;
    getSession: (guildId: string) => GuildMusicSession;
    listAllSessions: () => GuildMusicSession[];
    logger: ScopedLogger;
    dataDir?: string;
  }) {
    this.client = opts.client;
    this.getSession = opts.getSession;
    this.listAllSessions = opts.listAllSessions;
    this.logger = opts.logger;
    this.relay = new StreamRelay(opts.dataDir);
    this.sessionStore = new MusicSessionStore(opts.dataDir);

    const soundcloud = new SoundCloudPlugin();
    const youtube = new MerraYouTubePlugin({ relay: this.relay, fallback: soundcloud });
    const spotifyOpts =
      process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET
        ? {
            api: {
              clientId: process.env.SPOTIFY_CLIENT_ID,
              clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
            },
          }
        : {};
    const spotify = new SpotifyPlugin(spotifyOpts);
    const direct = new DirectLinkPlugin();
    const generic = new YtDlpPlugin({ update: false });

    this.distube = new DisTube(opts.client, {
      plugins: [youtube, spotify, soundcloud, direct, generic] as any,
      customFilters: {
        lofi: "lowpass=f=3200,highpass=f=120,asetrate=44100*0.95,aresample=44100",
        slowed: "asetrate=44100*0.85,aresample=44100,aecho=0.8:0.88:60:0.4",
        treble: "treble=g=5",
      },
      savePreviousSongs: true,
      emitAddSongWhenCreatingQueue: false,
      emitAddListWhenCreatingQueue: false,
      joinNewVoiceChannel: false,
      ffmpeg: {
        path: resolveFfmpegPath(),
        args: {
          input: { reconnect: 0, reconnect_streamed: 0, reconnect_delay_max: null as any },
        },
      },
    });

    this.bindEvents();
    this.saveInterval = setInterval(() => void this.persistSessions(), 15_000);
    this.saveInterval.unref();

    void getYtDlpVersion().then((st) => {
      if (st.ok) this.logger.info(`DisTube v5 + StreamRelay ready (yt-dlp ${st.version}, ffmpeg: ${resolveFfmpegPath()})`);
      else this.logger.warn(`yt-dlp belum terdeteksi (${st.binary}): ${st.error}. Jalankan 'npm run install:ytdlp'.`);
    });

    this.client.once(Events.ClientReady, () => {
      void this.restoreSessions();
    });
  }

  private async updateVoiceChannelStatus(voiceChannelId: string | null, statusText: string): Promise<void> {
    if (!voiceChannelId) return;
    try {
      await this.client.rest.put(`/channels/${voiceChannelId}/voice-status` as any, {
        body: { status: statusText.slice(0, 500) },
      });
    } catch {
      // Optional Discord feature — ignore if missing SetVoiceChannelStatus permission
    }
  }

  private syncFromQueue(queue: Queue): void {
    const guildId = queue.id;
    const session = this.getSession(guildId);
    const songs = queue.songs || [];
    session.current = songs[0] ? songToQueuedTrack(songs[0]) : null;
    session.queue = songs.slice(1).map(songToQueuedTrack);
    session.paused = queue.paused;
    session.volume = queue.volume;
    session.autoplay = queue.autoplay;
    session.voiceChannelId = queue.voiceChannel?.id ?? session.voiceChannelId;
    session.loopMode =
      queue.repeatMode === RepeatMode.SONG
        ? "track"
        : queue.repeatMode === RepeatMode.QUEUE
          ? "queue"
          : "off";
  }

  private bindEvents(): void {
    this.distube.on(DisTubeEvents.PLAY_SONG, (queue, song) => {
      this.syncFromQueue(queue);
      const s = this.getSession(queue.id);
      if (s.volume && queue.volume !== s.volume) {
        try {
          queue.setVolume(Math.min(150, Math.max(1, s.volume)));
        } catch {
          // ignore
        }
      }
      if (this.voiceStatusEnabled.get(queue.id) !== false) {
        void this.updateVoiceChannelStatus(queue.voiceChannel?.id ?? null, `🎵 ${song.name}`);
      }
      this.logger.info(`[${queue.id}] Now playing: ${song.name}`);
    });

    this.distube.on(DisTubeEvents.ADD_SONG, (queue) => this.syncFromQueue(queue));
    this.distube.on(DisTubeEvents.ADD_LIST, (queue) => this.syncFromQueue(queue));

    this.distube.on(DisTubeEvents.FINISH, (queue) => {
      const s = this.getSession(queue.id);
      const vcId = queue.voiceChannel?.id ?? s.voiceChannelId;
      s.current = null;
      s.queue = [];
      s.paused = false;
      void this.updateVoiceChannelStatus(vcId, "");
      if (!s.is247) {
        queue.voice.leave();
        s.voiceChannelId = null;
      }
    });

    this.distube.on(DisTubeEvents.DISCONNECT, (queue) => {
      const s = this.getSession(queue.id);
      void this.updateVoiceChannelStatus(queue.voiceChannel?.id ?? s.voiceChannelId, "");
      s.current = null;
      s.queue = [];
      s.paused = false;
      s.voiceChannelId = null;
    });

    this.distube.on(DisTubeEvents.ERROR, (error, queue) => {
      this.logger.warn(`[Music:${queue?.id ?? "global"}] DisTube error: ${describeMusicError(error)}`);
    });
  }

  async persistSessions(): Promise<void> {
    try {
      const active: SavedMusicSession[] = [];
      for (const s of this.listAllSessions()) {
        if (!s.voiceChannelId || (!s.current && !s.is247)) continue;
        const tracks: Array<{ title: string; url: string }> = [];
        if (s.current?.url) tracks.push({ title: s.current.title, url: s.current.url });
        for (const t of s.queue.slice(0, 25)) {
          if (t.url) tracks.push({ title: t.title, url: t.url });
        }
        active.push({
          guildId: s.guildId,
          voiceChannelId: s.voiceChannelId,
          volume: s.volume,
          loopMode: s.loopMode,
          autoplay: s.autoplay,
          is247: s.is247,
          filter: s.filter,
          radioName: s.radioName,
          accentColor: s.accentColor,
          tracks,
          savedAt: new Date().toISOString(),
        });
      }
      await this.sessionStore.saveAll(active);
    } catch {
      // non-fatal
    }
  }

  async restoreSessions(): Promise<void> {
    const saved = await this.sessionStore.loadAll();
    for (const item of saved) {
      const guild = this.client.guilds.cache.get(item.guildId);
      if (!guild) continue;
      const vc = (await guild.channels.fetch(item.voiceChannelId).catch(() => null)) as VoiceBasedChannel | null;
      if (!vc?.isVoiceBased()) continue;
      const s = this.getSession(item.guildId);
      s.volume = item.volume;
      s.loopMode = item.loopMode;
      s.autoplay = item.autoplay;
      s.is247 = item.is247;
      s.filter = item.filter;
      s.radioName = item.radioName;
      s.accentColor = item.accentColor;
      s.voiceChannelId = vc.id;
      if (item.tracks[0]?.url) {
        await this.play({ voiceChannel: vc, query: item.tracks[0].url, volume: item.volume }).catch(() => {});
      } else if (item.is247) {
        await this.distube.voices.join(vc).catch(() => {});
      }
    }
  }

  async join(voiceChannel: VoiceBasedChannel): Promise<void> {
    await this.distube.voices.join(voiceChannel);
    this.getSession(voiceChannel.guild.id).voiceChannelId = voiceChannel.id;
  }

  async play(params: {
    voiceChannel: VoiceBasedChannel;
    textChannel?: GuildTextBasedChannel | null;
    member?: GuildMember;
    query: string;
    volume?: number;
    radioName?: string;
    accentColor?: string;
  }): Promise<{ ok: boolean; error?: string; queue?: Queue }> {
    const guildId = params.voiceChannel.guild.id;
    const session = this.getSession(guildId);
    if (params.volume) session.volume = Math.min(150, Math.max(1, params.volume));
    if (params.radioName) session.radioName = params.radioName;
    if (params.accentColor) session.accentColor = params.accentColor;
    session.voiceChannelId = params.voiceChannel.id;

    try {
      await this.distube.play(params.voiceChannel, params.query, {
        textChannel: params.textChannel ?? undefined,
        member: params.member,
      });
      const q = this.distube.getQueue(guildId);
      if (q) {
        if (params.volume) {
          try {
            q.setVolume(session.volume);
          } catch {
            // ignore
          }
        }
        this.syncFromQueue(q);
      }
      return { ok: true, queue: q };
    } catch (err) {
      const msg = describeMusicError(err);
      this.logger.warn(`[Music:${guildId}] play() failed: ${msg}`);
      return { ok: false, error: msg };
    }
  }

  togglePause(guildId: string): boolean {
    const q = this.distube.getQueue(guildId);
    const s = this.getSession(guildId);
    if (!q) {
      s.paused = !s.paused;
      return s.paused;
    }
    if (q.paused) {
      q.resume();
      s.paused = false;
    } else {
      q.pause();
      s.paused = true;
    }
    return s.paused;
  }

  setPaused(guildId: string, paused: boolean): boolean {
    const q = this.distube.getQueue(guildId);
    const s = this.getSession(guildId);
    if (q) {
      if (paused && !q.paused) q.pause();
      else if (!paused && q.paused) q.resume();
    }
    s.paused = paused;
    return paused;
  }

  async skip(guildId: string): Promise<QueuedTrack | null> {
    const q = this.distube.getQueue(guildId);
    const s = this.getSession(guildId);
    if (!q) {
      s.current = s.queue.shift() ?? null;
      return s.current;
    }
    if (q.songs.length <= 1 && !q.autoplay) {
      await q.stop().catch(() => {});
      s.current = null;
      s.queue = [];
      return null;
    }
    const next = await q.skip().catch(() => null);
    this.syncFromQueue(q);
    return next ? songToQueuedTrack(next) : s.current;
  }

  async previous(guildId: string): Promise<QueuedTrack | null> {
    const q = this.distube.getQueue(guildId);
    if (!q) return null;
    const prev = await q.previous().catch(() => null);
    this.syncFromQueue(q);
    return prev ? songToQueuedTrack(prev) : null;
  }

  async seek(guildId: string, seconds: number): Promise<boolean> {
    const q = this.distube.getQueue(guildId);
    if (!q || !q.songs[0]) return false;
    const maxSec = Math.max(0, (q.songs[0].duration || 0) - 1);
    const target = Math.max(0, Math.min(seconds, maxSec || seconds));
    await q.seek(target);
    return true;
  }

  async jump(guildId: string, position: number): Promise<QueuedTrack | null> {
    const q = this.distube.getQueue(guildId);
    if (!q || position < 1 || position >= q.songs.length) return null;
    const song = await q.jump(position).catch(() => null);
    this.syncFromQueue(q);
    return song ? songToQueuedTrack(song) : null;
  }

  removeTrack(guildId: string, position: number): QueuedTrack | null {
    const q = this.distube.getQueue(guildId);
    if (q && position >= 1 && position < q.songs.length) {
      const [removed] = q.songs.splice(position, 1);
      this.syncFromQueue(q);
      return removed ? songToQueuedTrack(removed) : null;
    }
    const s = this.getSession(guildId);
    if (position >= 1 && position <= s.queue.length) {
      const [removed] = s.queue.splice(position - 1, 1);
      return removed ?? null;
    }
    return null;
  }

  moveTrack(guildId: string, fromPos: number, toPos: number): boolean {
    const q = this.distube.getQueue(guildId);
    if (q && fromPos >= 1 && fromPos < q.songs.length && toPos >= 1 && toPos < q.songs.length) {
      const [item] = q.songs.splice(fromPos, 1);
      if (!item) return false;
      q.songs.splice(toPos, 0, item);
      this.syncFromQueue(q);
      return true;
    }
    return false;
  }

  clearQueue(guildId: string): number {
    const q = this.distube.getQueue(guildId);
    if (q && q.songs.length > 1) {
      const removed = q.songs.length - 1;
      q.songs.splice(1);
      this.syncFromQueue(q);
      return removed;
    }
    const s = this.getSession(guildId);
    const cnt = s.queue.length;
    s.queue = [];
    return cnt;
  }

  toggleAutoplay(guildId: string): boolean {
    const q = this.distube.getQueue(guildId);
    const s = this.getSession(guildId);
    if (q) {
      s.autoplay = q.toggleAutoplay();
    } else {
      s.autoplay = !s.autoplay;
    }
    return s.autoplay;
  }

  getCurrentTimeSec(guildId: string): number {
    return Math.floor(this.distube.getQueue(guildId)?.currentTime ?? 0);
  }

  setSleepTimer(guildId: string, minutes: number): { active: boolean; endsAt?: number } {
    const existing = this.sleepTimers.get(guildId);
    if (existing) {
      clearTimeout(existing.timer);
      this.sleepTimers.delete(guildId);
    }
    if (minutes <= 0) return { active: false };
    const endsAt = Date.now() + minutes * 60_000;
    const timer = setTimeout(() => {
      this.sleepTimers.delete(guildId);
      const s = this.getSession(guildId);
      s.is247 = false;
      void this.stop(guildId);
    }, minutes * 60_000);
    timer.unref();
    this.sleepTimers.set(guildId, { timer, endsAt });
    return { active: true, endsAt };
  }

  setVoiceStatusEnabled(guildId: string, enabled: boolean): boolean {
    this.voiceStatusEnabled.set(guildId, enabled);
    if (!enabled) {
      const s = this.getSession(guildId);
      void this.updateVoiceChannelStatus(s.voiceChannelId, "");
    }
    return enabled;
  }

  async stop(guildId: string): Promise<void> {
    const q = this.distube.getQueue(guildId);
    const s = this.getSession(guildId);
    const vcId = q?.voiceChannel?.id ?? s.voiceChannelId;
    if (q) {
      await q.stop().catch(() => {});
      if (!s.is247) q.voice.leave();
    }
    void this.updateVoiceChannelStatus(vcId, "");
    s.current = null;
    s.queue = [];
    s.paused = false;
  }

  setVolume(guildId: string, volume: number): number {
    const clamped = Math.min(150, Math.max(1, Math.round(volume)));
    const s = this.getSession(guildId);
    s.volume = clamped;
    const q = this.distube.getQueue(guildId);
    if (q) {
      try {
        q.setVolume(clamped);
      } catch {
        // ignore
      }
    }
    return clamped;
  }

  cycleLoop(guildId: string, explicitMode?: "off" | "track" | "queue"): "off" | "track" | "queue" {
    const s = this.getSession(guildId);
    const next =
      explicitMode ?? (s.loopMode === "off" ? "track" : s.loopMode === "track" ? "queue" : "off");
    s.loopMode = next;
    const q = this.distube.getQueue(guildId);
    if (q) {
      q.setRepeatMode(
        next === "track" ? RepeatMode.SONG : next === "queue" ? RepeatMode.QUEUE : RepeatMode.DISABLED
      );
    }
    return next;
  }

  async shuffle(guildId: string): Promise<void> {
    const q = this.distube.getQueue(guildId);
    if (q) {
      await q.shuffle().catch(() => {});
      this.syncFromQueue(q);
    } else {
      const s = this.getSession(guildId);
      for (let i = s.queue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [s.queue[i], s.queue[j]] = [s.queue[j], s.queue[i]];
      }
    }
  }

  setFilter(guildId: string, filterName: string): string {
    const s = this.getSession(guildId);
    s.filter = filterName;
    const q = this.distube.getQueue(guildId);
    if (q) {
      try {
        if (filterName === "off") q.filters.clear();
        else q.filters.set([filterName]);
      } catch {
        // ignore unsupported filter
      }
    }
    return filterName;
  }

  async destroy(): Promise<void> {
    if (this.saveInterval) clearInterval(this.saveInterval);
    for (const t of this.sleepTimers.values()) clearTimeout(t.timer);
    this.sleepTimers.clear();
    await this.persistSessions();
    for (const q of this.distube.queues.collection.values()) {
      await q.stop().catch(() => {});
      q.voice.leave();
    }
    this.relay.close();
  }
}
