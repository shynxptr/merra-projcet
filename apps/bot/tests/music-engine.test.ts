import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildYtDlpBaseArgs, proxyForGuild } from "../src/modules/music/ytdlp.js";
import { parseYouTubeUrl } from "../src/modules/music/relay.js";
import { cleanTrackTitle } from "../src/modules/music/lyrics.js";
import { MusicSessionStore } from "../src/modules/music/session.js";
import { musicModule, parseTimeToSec } from "../src/modules/music/index.js";

test("ytdlp: buildYtDlpBaseArgs wires PO Token, Cookies, JS runtime, and sticky proxy", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-ytdlp-"));
  const cookiesFile = path.join(tmpDir, "cookies.txt");
  fs.writeFileSync(cookiesFile, "# Netscape HTTP Cookie File\n", "utf8");

  const prevPo = process.env.YOUTUBE_PO_TOKEN;
  const prevCookies = process.env.YOUTUBE_COOKIES;
  const prevProxies = process.env.YOUTUBE_PROXIES;

  try {
    process.env.YOUTUBE_PO_TOKEN = "TEST_PO_TOKEN_123";
    process.env.YOUTUBE_COOKIES = cookiesFile;
    process.env.YOUTUBE_PROXIES = "http://proxy1.local:8080,http://proxy2.local:8080";

    const proxy = proxyForGuild("guild-abc");
    assert.ok(proxy === "http://proxy1.local:8080" || proxy === "http://proxy2.local:8080");
    assert.equal(proxyForGuild("guild-abc"), proxy);

    const args = buildYtDlpBaseArgs({ proxy });
    assert.ok(args.includes("--js-runtimes"), "includes --js-runtimes");
    assert.ok(args.includes("--cookies"), "includes --cookies");
    assert.ok(args.includes(cookiesFile), "includes cookies path");
    assert.ok(args.includes("--extractor-args"), "includes --extractor-args");
    assert.ok(args.some((a) => a.includes("po_token=web.gvs+TEST_PO_TOKEN_123")), "embeds PO Token");
    assert.ok(args.includes("--proxy"), "includes sticky --proxy");
    assert.ok(args.includes(proxy!), "includes resolved proxy value");
  } finally {
    if (prevPo === undefined) delete process.env.YOUTUBE_PO_TOKEN;
    else process.env.YOUTUBE_PO_TOKEN = prevPo;
    if (prevCookies === undefined) delete process.env.YOUTUBE_COOKIES;
    else process.env.YOUTUBE_COOKIES = prevCookies;
    if (prevProxies === undefined) delete process.env.YOUTUBE_PROXIES;
    else process.env.YOUTUBE_PROXIES = prevProxies;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("relay: parseYouTubeUrl classifies video, shorts, playlist, youtu.be, and mix URLs", () => {
  const v1 = parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  assert.equal(v1?.type, "video");
  assert.equal(v1?.id, "dQw4w9WgXcQ");

  const v2 = parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=42");
  assert.equal(v2?.type, "video");
  assert.equal(v2?.id, "dQw4w9WgXcQ");

  const v3 = parseYouTubeUrl("https://youtube.com/shorts/dQw4w9WgXcQ");
  assert.equal(v3?.type, "video");
  assert.equal(v3?.id, "dQw4w9WgXcQ");

  const pl = parseYouTubeUrl("https://www.youtube.com/playlist?list=PL1234567890");
  assert.equal(pl?.type, "playlist");
  assert.equal(pl?.id, "PL1234567890");

  const mix = parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ");
  assert.equal(mix?.type, "video");
  assert.equal(mix?.id, "dQw4w9WgXcQ");

  assert.equal(parseYouTubeUrl("https://open.spotify.com/track/123"), null);
});

test("lyrics: cleanTrackTitle strips YouTube tags and extracts artist/title", () => {
  const c1 = cleanTrackTitle("Tulus - Hati-Hati di Jalan (Official Music Video) [4K Remastered]");
  assert.equal(c1.artist, "Tulus");
  assert.equal(c1.title, "Hati-Hati di Jalan");

  const c2 = cleanTrackTitle("NIKI - Lowkey (feat. 88rising) Lyrics");
  assert.equal(c2.artist, "NIKI");
  assert.equal(c2.title, "Lowkey");
});

test("session: MusicSessionStore atomically saves and loads guild sessions", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-msess-"));
  try {
    const store = new MusicSessionStore(tmpDir);
    await store.saveAll([
      {
        guildId: "g1",
        voiceChannelId: "vc1",
        radioName: "Merra FM",
        accentColor: "#0EA5E9",
        volume: 85,
        loopMode: "queue",
        autoplay: true,
        is247: true,
        filter: "lofi",
        tracks: [{ title: "Test Song", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }],
        savedAt: new Date().toISOString(),
      },
    ]);
    const loaded = await store.loadAll();
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].guildId, "g1");
    assert.equal(loaded[0].is247, true);
    assert.equal(loaded[0].filter, "lofi");
    assert.equal(loaded[0].tracks.length, 1);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("musicModule: parseTimeToSec and all slash commands pass Discord schema limits (100% Free)", () => {
  assert.equal(parseTimeToSec("90"), 90);
  assert.equal(parseTimeToSec("1:30"), 90);
  assert.equal(parseTimeToSec("1:02:05"), 3725);
  assert.equal(parseTimeToSec("abc"), null);

  const cmds = musicModule.commands ?? [];
  assert.ok(cmds.length >= 25, `expected >= 25 music slash commands, got ${cmds.length}`);

  const names = new Set<string>();
  for (const cmd of cmds) {
    const json = cmd.data.toJSON();
    assert.ok(json.description.length <= 100, `command /${json.name} description > 100 chars`);
    assert.ok(!["prem", "premium", "redeem", "bots"].includes(json.name), `no VIP command: ${json.name}`);
    names.add(json.name);
  }
  for (const required of [
    "play",
    "nowplaying",
    "search",
    "lyrics",
    "queue",
    "sleep",
    "voicestatus",
    "247",
    "filter",
    "favorite",
    "history",
  ]) {
    assert.ok(names.has(required), `missing required command /${required}`);
  }
});
