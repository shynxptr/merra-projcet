#!/usr/bin/env node
/**
 * Auto-installer for the official self-contained yt-dlp "onedir" build (no Python required).
 * Downloads into data/bin/yt-dlp-dist/ for Linux, macOS, or Windows.
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";

const INSTALL_DIR = path.resolve(process.cwd(), "data", "bin", "yt-dlp-dist");
const BASE_URL = process.env.YTDLP_DOWNLOAD_BASE || "https://github.com/yt-dlp/yt-dlp/releases/latest/download";

function pickAsset() {
  const { platform, arch } = process;
  if (platform === "win32") {
    return { x64: "yt-dlp_win.zip", ia32: "yt-dlp_win_x86.zip", arm64: "yt-dlp_win_arm64.zip" }[arch] || null;
  }
  if (platform === "darwin") return "yt-dlp_macos.zip";
  if (platform === "linux") {
    if (arch === "x64") return "yt-dlp_linux.zip";
    if (arch === "arm64") return "yt-dlp_linux_aarch64.zip";
  }
  return null;
}

async function main() {
  const asset = pickAsset();
  if (!asset) {
    console.error(`[install-ytdlp] Unsupported platform: ${process.platform}/${process.arch}`);
    process.exit(1);
  }
  const url = `${BASE_URL}/${asset}`;
  console.log(`[install-ytdlp] Downloading ${url}...`);
  const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());

  await fsp.mkdir(path.dirname(INSTALL_DIR), { recursive: true });
  const zipPath = path.join(path.dirname(INSTALL_DIR), asset);
  await fsp.writeFile(zipPath, buf);

  await fsp.rm(INSTALL_DIR, { recursive: true, force: true });
  await fsp.mkdir(INSTALL_DIR, { recursive: true });

  if (process.platform === "win32") {
    execFileSync("powershell", ["-NoProfile", "-Command", `Expand-Archive -Force '${zipPath}' '${INSTALL_DIR}'`]);
  } else {
    execFileSync("unzip", ["-oq", zipPath, "-d", INSTALL_DIR]);
    const binPath = path.join(INSTALL_DIR, "yt-dlp");
    if (fs.existsSync(binPath)) fs.chmodSync(binPath, 0o755);
  }
  await fsp.rm(zipPath, { force: true });
  console.log(`[install-ytdlp] Installed yt-dlp into ${INSTALL_DIR}`);
}

main().catch((err) => {
  console.error("[install-ytdlp] Failed:", err.message);
  process.exit(1);
});
