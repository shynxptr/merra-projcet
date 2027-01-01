import fs from "node:fs";
import { createRequire } from "node:module";
import type { Client, GuildMember, GuildTextBasedChannel, VoiceBasedChannel } from "discord.js";
import { DisTube, Events as DisTubeEvents, RepeatMode, type Queue, type Song } from "distube";
import { SpotifyPlugin } from "@distube/spotify";
import { SoundCloudPlugin } from "@distube/soundcloud";
import { DirectLinkPlugin } from "@distube/direct-link";
import { YtDlpPlugin } from "@distube/yt-dlp";
import type { ScopedLogger } from "../../core/logger.js";
import type { GuildMusicSession, QueuedTrack } from "./index.js";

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
  private readonly getSession: (guildId: string) => GuildMusicSession;
  private readonly logger: ScopedLogger;

  constructor(opts: {
    client: Client;
    getSession: (guildId: string) => GuildMusicSession;
    logger: ScopedLogger;
  }) {
    this.getSession = opts.getSession;
    this.logger = opts.logger;

    const spotifyOpts =
      process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET
        ? {
            api: {
              clientId: process.env.SPOTIFY_CLIENT_ID,
              clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
            },
          }
        : {};

    this.distube = new DisTube(opts.client, {
      plugins: [
        new SpotifyPlugin(spotifyOpts),
        new SoundCloudPlugin(),
        new DirectLinkPlugin(),
        new YtDlpPlugin({ update: false }),
      ] as any,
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
      },
    });

    this.bindEvents();
    this.logger.info(`DisTube v5 Audio Engine ready (ffmpeg: ${resolveFfmpegPath()})`);
  }

  private syncFromQueue(queue: Queue): void {
    const guildId = queue.id;
    const session = this.getSession(guildId);
    const songs = queue.songs || [];
    session.current = songs[0] ? songToQueuedTrack(songs[0]) : null;
    session.queue = songs.slice(1).map(songToQueuedTrack);
    session.paused = queue.paused;
    session.volume = queue.volume;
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
      this.logger.info(`[${queue.id}] Now playing: ${song.name}`);
    });

    this.distube.on(DisTubeEvents.ADD_SONG, (queue) => {
      this.syncFromQueue(queue);
    });

    this.distube.on(DisTubeEvents.ADD_LIST, (queue) => {
      this.syncFromQueue(queue);
    });

    this.distube.on(DisTubeEvents.FINISH, (queue) => {
      const s = this.getSession(queue.id);
      s.current = null;
      s.queue = [];
      s.paused = false;
      if (!s.is247) {
        queue.voice.leave();
        s.voiceChannelId = null;
      }
    });

    this.distube.on(DisTubeEvents.DISCONNECT, (queue) => {
      const s = this.getSession(queue.id);
      s.current = null;
      s.queue = [];
      s.paused = false;
      s.voiceChannelId = null;
    });

    this.distube.on(DisTubeEvents.ERROR, (error, queue) => {
      this.logger.warn(`[Music:${queue?.id ?? "global"}] DisTube error: ${error.message}`);
    });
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
      const msg = err instanceof Error ? err.message : "Gagal memutar audio.";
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

  async skip(guildId: string): Promise<QueuedTrack | null> {
    const q = this.distube.getQueue(guildId);
    const s = this.getSession(guildId);
    if (!q) {
      s.current = s.queue.shift() ?? null;
      return s.current;
    }
    if (q.songs.length <= 1) {
      await q.stop().catch(() => {});
      s.current = null;
      s.queue = [];
      return null;
    }
    const next = await q.skip().catch(() => null);
    this.syncFromQueue(q);
    return next ? songToQueuedTrack(next) : s.current;
  }

  async stop(guildId: string): Promise<void> {
    const q = this.distube.getQueue(guildId);
    const s = this.getSession(guildId);
    if (q) {
      await q.stop().catch(() => {});
      if (!s.is247) q.voice.leave();
    }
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

  cycleLoop(guildId: string): "off" | "track" | "queue" {
    const s = this.getSession(guildId);
    const next = s.loopMode === "off" ? "track" : s.loopMode === "track" ? "queue" : "off";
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
    for (const q of this.distube.queues.collection.values()) {
      await q.stop().catch(() => {});
      q.voice.leave();
    }
  }
}
