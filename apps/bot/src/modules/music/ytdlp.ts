import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";

const isWindows = process.platform === "win32";
const defaultBinName = isWindows ? "yt-dlp.exe" : "yt-dlp";

export interface YtDlpEnvSettings {
  path: string;
  cookiesFile: string;
  cookiesFromBrowser: string;
  poToken: string;
  extractorArgs: string;
  proxies: string[];
}

export function readYtDlpSettings(): YtDlpEnvSettings {
  const rawProxies = (process.env.YOUTUBE_PROXIES || "")
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    path: (process.env.YTDLP_PATH || "").trim(),
    cookiesFile: (process.env.YOUTUBE_COOKIES || "").trim(),
    cookiesFromBrowser: (process.env.YOUTUBE_COOKIES_FROM_BROWSER || "").trim(),
    poToken: (process.env.YOUTUBE_PO_TOKEN || "").trim(),
    extractorArgs: (process.env.YTDLP_EXTRACTOR_ARGS || "").trim(),
    proxies: rawProxies,
  };
}

/**
 * Locate yt-dlp: YTDLP_PATH > local data/bin/yt-dlp-dist/yt-dlp > yt-dlp on PATH.
 */
export function resolveYtDlpBinary(): string {
  const settings = readYtDlpSettings();
  if (settings.path && fs.existsSync(settings.path)) return settings.path;
  const local = path.resolve(process.cwd(), "data", "bin", "yt-dlp-dist", defaultBinName);
  if (fs.existsSync(local)) return local;
  const rootLocal = path.resolve(process.cwd(), "..", "..", "data", "bin", "yt-dlp-dist", defaultBinName);
  if (fs.existsSync(rootLocal)) return rootLocal;
  return defaultBinName;
}

/**
 * Pick a sticky proxy for a guild so YouTube stream URLs stay bound to the same egress IP.
 */
export function proxyForGuild(guildId?: string | null): string | null {
  const proxies = readYtDlpSettings().proxies;
  if (!proxies.length) return null;
  if (proxies.length === 1 || !guildId) return proxies[0]!;
  const hash = crypto.createHash("sha1").update(String(guildId)).digest().readUInt32BE(0);
  return proxies[hash % proxies.length]!;
}

/**
 * Build base yt-dlp arguments including PO Token, Cookies, Node JS runtime, and Proxy.
 */
export function buildYtDlpBaseArgs(opts?: { proxy?: string | null }): string[] {
  const settings = readYtDlpSettings();
  const args = [
    "--ignore-config",
    "--no-warnings",
    "--no-progress",
    "--no-check-certificates",
    "--socket-timeout",
    "10",
    "--retries",
    "2",
    "--js-runtimes",
    `node:${process.execPath}`,
  ];

  if (settings.cookiesFile && fs.existsSync(settings.cookiesFile)) {
    args.push("--cookies", settings.cookiesFile);
  } else if (settings.cookiesFromBrowser) {
    args.push("--cookies-from-browser", settings.cookiesFromBrowser);
  }

  const extractorArgs: string[] = [];
  if (settings.poToken) {
    extractorArgs.push(`youtube:po_token=web.gvs+${settings.poToken};player_client=web,default`);
  }
  if (settings.extractorArgs) {
    extractorArgs.push(settings.extractorArgs);
  }
  for (const val of extractorArgs) {
    args.push("--extractor-args", val);
  }

  if (opts?.proxy) {
    args.push("--proxy", opts.proxy);
  }
  return args;
}

export function cleanYtDlpError(stderr: string): string {
  const line = String(stderr)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.startsWith("ERROR:"))
    .pop();
  return (line || String(stderr).trim().split(/\r?\n/).pop() || "yt-dlp gagal memproses audio")
    .replace(/^ERROR:\s*/, "")
    .replace(/^\[[^\]]+\]\s*[\w-]+:\s*/, "")
    .slice(0, 280);
}

export function runYtDlpJson(
  extraArgs: string[],
  opts?: { proxy?: string | null; timeoutMs?: number }
): Promise<any> {
  return new Promise((resolve, reject) => {
    const bin = resolveYtDlpBinary();
    const args = [...buildYtDlpBaseArgs({ proxy: opts?.proxy }), ...extraArgs];
    const child = spawn(bin, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("yt-dlp timeout saat mengambil metadata lagu."));
    }, opts?.timeoutMs ?? 25_000);

    child.stdout?.on("data", (d) => (stdout += d.toString()));
    child.stderr?.on("data", (d) => (stderr += d.toString()));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`yt-dlp tidak ditemukan (${bin}): ${err.message}`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(cleanYtDlpError(stderr)));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(new Error("Gagal membaca output JSON dari yt-dlp."));
      }
    });
  });
}

export async function searchYouTubeTracks(
  query: string,
  limit = 6,
  guildId?: string | null
): Promise<Array<{ id: string; title: string; author: string; url: string; durationSec: number; thumbnail?: string }>> {
  const proxy = proxyForGuild(guildId);
  const data = await runYtDlpJson(
    ["--flat-playlist", "-J", `ytsearch${Math.min(Math.max(limit, 1), 10)}:${query}`],
    { proxy, timeoutMs: 20_000 }
  );
  const entries = Array.isArray(data?.entries) ? data.entries : [];
  return entries
    .filter((e: any) => e && e.id && e.title && !/^\[(Private|Deleted|Unavailable) video\]$/i.test(e.title))
    .map((e: any) => ({
      id: String(e.id),
      title: String(e.title),
      author: String(e.uploader || e.channel || "YouTube"),
      url: `https://www.youtube.com/watch?v=${e.id}`,
      durationSec: Number(e.duration || 0),
      thumbnail: `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
    }));
}

export async function getYtDlpVersion(): Promise<{ ok: boolean; version?: string; binary: string; error?: string }> {
  const binary = resolveYtDlpBinary();
  return new Promise((resolve) => {
    const child = spawn(binary, ["--version"], { windowsHide: true });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({ ok: false, binary, error: "timeout" });
    }, 10_000);
    child.stdout?.on("data", (d) => (out += d.toString()));
    child.stderr?.on("data", (d) => (err += d.toString()));
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ ok: false, binary, error: e.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ ok: true, binary, version: out.trim() });
      else resolve({ ok: false, binary, error: cleanYtDlpError(err) });
    });
  });
}
