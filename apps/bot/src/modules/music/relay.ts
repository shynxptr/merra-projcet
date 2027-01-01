import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { PlayableExtractorPlugin, Playlist, Song, type ResolveOptions } from "distube";
import {
  buildYtDlpBaseArgs,
  cleanYtDlpError,
  proxyForGuild,
  resolveYtDlpBinary,
  runYtDlpJson,
  searchYouTubeTracks,
} from "./ytdlp.js";

const AUDIO_FORMAT = "bestaudio[acodec=opus]/bestaudio/best";
const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const VIDEO_ID = /^[\w-]{11}$/;
const ENTRY_TTL_MS = 6 * 3600_000;
const MAX_ENTRIES = 300;
const UNUSED_INFO_KEYS = [
  "automatic_captions",
  "subtitles",
  "thumbnails",
  "heatmap",
  "chapters",
  "description",
  "requested_subtitles",
];

function trimInfo(info: Record<string, any>): Record<string, any> {
  const trimmed = { ...info };
  for (const key of UNUSED_INFO_KEYS) delete trimmed[key];
  if (Array.isArray(info.formats) && info.format_id) {
    const chosen = info.formats.filter((f: any) => f.format_id === info.format_id);
    if (chosen.length) trimmed.formats = chosen;
  }
  return trimmed;
}

interface RelayEntry {
  proxy: string | null;
  url: string | null;
  infoFile: string | null;
  format: string;
  timer: NodeJS.Timeout | null;
}

/**
 * Local HTTP Audio Stream Relay (ported from Murphy-Music-Radio).
 * ffmpeg reads from http://127.0.0.1:<port>/<id> while yt-dlp handles PO tokens,
 * cookies, proxies, chunked range requests, and HLS cleanly without 403 drops.
 */
export class StreamRelay {
  private readonly dir: string;
  private readonly entries = new Map<string, RelayEntry>();
  private readonly errors = new Map<string, string>();
  private server: http.Server | null = null;
  private port: number | null = null;
  private starting: Promise<void> | null = null;

  constructor(baseDataDir = path.resolve(process.cwd(), "data")) {
    this.dir = path.join(baseDataDir, "relay", String(process.pid));
    fs.rmSync(this.dir, { recursive: true, force: true });
    fs.mkdirSync(this.dir, { recursive: true });
  }

  start(): Promise<void> {
    this.starting ??= new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => this.handleRequest(req, res));
      this.server.on("error", reject);
      this.server.listen(0, "127.0.0.1", () => {
        const addr = this.server?.address();
        this.port = typeof addr === "object" && addr ? addr.port : null;
        this.server?.unref();
        resolve();
      });
    });
    return this.starting;
  }

  async register(opts: { info?: Record<string, any> | null; url?: string | null; proxy?: string | null }): Promise<string> {
    await this.start();
    const id = crypto.randomBytes(12).toString("hex");
    const entry: RelayEntry = {
      proxy: opts.proxy ?? null,
      url: opts.url ?? null,
      infoFile: null,
      format: AUDIO_FORMAT,
      timer: null,
    };
    if (opts.info) {
      entry.infoFile = path.join(this.dir, `${id}.json`);
      entry.format = opts.info.format_id || AUDIO_FORMAT;
      await fsp.writeFile(entry.infoFile, JSON.stringify(trimInfo(opts.info)));
    }
    entry.timer = setTimeout(() => this.forget(id), ENTRY_TTL_MS);
    entry.timer.unref();
    this.entries.set(id, entry);
    while (this.entries.size > MAX_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest) this.forget(oldest);
    }
    return `http://127.0.0.1:${this.port}/${id}`;
  }

  private forget(id: string): void {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (entry.timer) clearTimeout(entry.timer);
    if (entry.infoFile) fsp.rm(entry.infoFile, { force: true }).catch(() => {});
    this.entries.delete(id);
    this.errors.delete(id);
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const id = (req.url || "").replace(/^\/+/, "").split("?")[0] || "";
    const entry = this.entries.get(id);
    if (!entry) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const source = entry.infoFile
      ? ["--load-info-json", entry.infoFile, "-f", entry.format]
      : ["-f", entry.format, "--", entry.url || ""];

    const args = [...buildYtDlpBaseArgs({ proxy: entry.proxy }), ...source, "-o", "-"];
    const child = spawn(resolveYtDlpBinary(), args, { windowsHide: true });
    let stderr = "";
    let headerSent = false;

    child.stdout?.on("data", (chunk) => {
      if (!headerSent) {
        headerSent = true;
        res.writeHead(200, { "Content-Type": "application/octet-stream" });
      }
      if (!res.destroyed) res.write(chunk);
    });

    child.stderr?.on("data", (d) => {
      stderr += d.toString();
    });

    child.on("close", (code) => {
      if (code !== 0 && stderr) {
        this.errors.set(id, cleanYtDlpError(stderr));
      }
      if (!headerSent && !res.headersSent) {
        res.writeHead(502);
        res.end("Stream error");
      } else if (!res.destroyed) {
        res.end();
      }
    });

    req.on("close", () => {
      if (!child.killed) child.kill("SIGTERM");
    });
  }

  close(): void {
    for (const id of [...this.entries.keys()]) this.forget(id);
    this.server?.close();
    this.server = null;
    fs.rmSync(this.dir, { recursive: true, force: true });
  }
}

export function parseYouTubeUrl(input: string): { type: "video" | "playlist"; id: string } | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (!YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null;
  const list = url.searchParams.get("list");
  let videoId = url.searchParams.get("v");
  if (url.hostname.endsWith("youtu.be")) videoId = url.pathname.slice(1).split("/")[0] || null;
  const pathMatch = url.pathname.match(/^\/(?:shorts|live|embed|v)\/([\w-]{11})/);
  if (pathMatch) videoId = pathMatch[1] || null;

  const hasVideo = Boolean(videoId && VIDEO_ID.test(videoId));
  const isMix = Boolean(list && list.startsWith("RD"));
  if (list && /^[\w-]+$/.test(list) && !(isMix && hasVideo)) return { type: "playlist", id: list };
  if (hasVideo && videoId) return { type: "video", id: videoId };
  return null;
}

/**
 * Custom DisTube v5 YouTube Plugin powered by yt-dlp (PO Token + Cookies + Sticky Proxy) + Local StreamRelay,
 * with automatic SoundCloud fallback if YouTube blocks a query!
 */
export class MerraYouTubePlugin extends PlayableExtractorPlugin {
  private readonly relay: StreamRelay;
  private readonly fallbackPlugin?: any;

  constructor(opts: { relay: StreamRelay; fallback?: any }) {
    super();
    this.relay = opts.relay;
    this.fallbackPlugin = opts.fallback;
  }

  override validate(url: string): boolean {
    if (parseYouTubeUrl(url)) return true;
    return !/^https?:\/\//i.test(url.trim());
  }

  override async resolve<T>(url: string, options: ResolveOptions<T>): Promise<Song<T> | Playlist<T>> {
    const guildId = options.member?.guild?.id ?? null;
    const proxy = proxyForGuild(guildId);
    const parsed = parseYouTubeUrl(url);

    try {
      if (parsed?.type === "playlist") {
        const data = await runYtDlpJson(
          ["--flat-playlist", "-J", `https://www.youtube.com/playlist?list=${parsed.id}`],
          { proxy }
        );
        const entries = Array.isArray(data?.entries) ? data.entries.slice(0, 100) : [];
        const songs = entries
          .filter((e: any) => e && e.id && e.title)
          .map(
            (e: any) =>
              new Song(
                {
                  plugin: this as any,
                  source: "youtube",
                  playFromSource: true,
                  id: String(e.id),
                  name: String(e.title),
                  url: `https://www.youtube.com/watch?v=${e.id}`,
                  duration: Number(e.duration || 0),
                  thumbnail: `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
                  uploader: { name: String(e.uploader || e.channel || "YouTube") },
                },
                options
              )
          );
        return new Playlist({ source: "youtube", name: data?.title || "YouTube Playlist", songs }, options);
      }

      const target = parsed?.type === "video" ? `https://www.youtube.com/watch?v=${parsed.id}` : `ytsearch1:${url}`;
      const infoRaw = await runYtDlpJson(["-f", AUDIO_FORMAT, "-J", target], { proxy });
      const info = Array.isArray(infoRaw?.entries) ? infoRaw.entries[0] : infoRaw;
      if (!info?.id) throw new Error("Lagu tidak ditemukan di YouTube.");

      const song = new Song(
        {
          plugin: this as any,
          source: "youtube",
          playFromSource: true,
          id: String(info.id),
          name: String(info.title || info.fulltitle || info.id),
          url: VIDEO_ID.test(String(info.id)) ? `https://www.youtube.com/watch?v=${info.id}` : String(info.webpage_url || url),
          isLive: Boolean(info.is_live),
          duration: info.is_live ? 0 : Number(info.duration || 0),
          thumbnail: VIDEO_ID.test(String(info.id))
            ? `https://i.ytimg.com/vi/${info.id}/hqdefault.jpg`
            : info.thumbnail,
          uploader: { name: String(info.uploader || info.channel || "YouTube") },
        },
        options
      );
      (song as any)._ytdlpInfo = info;
      return song;
    } catch (err) {
      // Automatic fallback to SoundCloud for text searches when YouTube fails/blocks
      if (!parsed && this.fallbackPlugin?.searchSong) {
        const scSong = await this.fallbackPlugin.searchSong(url, options).catch(() => null);
        if (scSong) return scSong;
      }
      throw err;
    }
  }

  override async getStreamURL<T>(song: Song<T>): Promise<string> {
    const guildId = song.member?.guild?.id ?? null;
    const proxy = proxyForGuild(guildId);
    const cachedInfo = (song as any)._ytdlpInfo;
    if (cachedInfo) {
      return this.relay.register({ info: cachedInfo, proxy });
    }
    const info = await runYtDlpJson(["-f", AUDIO_FORMAT, "-J", song.url || ""], { proxy });
    return this.relay.register({ info, proxy });
  }

  override async getRelatedSongs(song: Song): Promise<Song[]> {
    try {
      const cleanName = (song.name || "").replace(/\([^)]*\)|\[[^\]]*\]/g, "").trim();
      const results = await searchYouTubeTracks(`${cleanName} ${song.uploader?.name || ""} mix`, 5);
      return results
        .filter((r) => r.id !== song.id)
        .slice(0, 3)
        .map(
          (r) =>
            new Song({
              plugin: this as any,
              source: "youtube",
              playFromSource: true,
              id: r.id,
              name: r.title,
              url: r.url,
              duration: r.durationSec,
              thumbnail: r.thumbnail,
              uploader: { name: r.author },
            })
        );
    } catch {
      return [];
    }
  }
}
