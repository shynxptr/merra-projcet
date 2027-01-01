import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type GuildMember,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";
import { renderProfileCardPng } from "../../core/phase2-canvas.js";
import { renderNowPlayingCardPng } from "../../core/phase3-canvas.js";
import { buildV2Card } from "../../core/v2-ui.js";
import { MerraMusicEngine } from "./engine.js";
import { findSongLyrics } from "./lyrics.js";
import { searchYouTubeTracks } from "./ytdlp.js";

type YtSearchResult = Awaited<ReturnType<typeof searchYouTubeTracks>>[number];

let musicEngine: MerraMusicEngine | null = null;
export function getMusicEngine(): MerraMusicEngine | null {
  return musicEngine;
}

export interface QueuedTrack {
  id: string;
  title: string;
  author: string;
  url: string;
  durationSec: number;
  requesterId: string;
  requesterName: string;
}

export interface GuildMusicSession {
  guildId: string;
  current: QueuedTrack | null;
  queue: QueuedTrack[];
  volume: number;
  paused: boolean;
  loopMode: "off" | "track" | "queue";
  autoplay: boolean;
  is247: boolean;
  filter: string;
  radioName: string;
  accentColor: string;
  voiceChannelId: string | null;
}

const sessions = new Map<string, GuildMusicSession>();
const searchCache = new Map<string, { results: YtSearchResult[]; expiresAt: number }>();

export function getOrCreateMusicSession(
  guildId: string,
  defaults?: { volume?: number; radioName?: string; accentColor?: string }
): GuildMusicSession {
  let s = sessions.get(guildId);
  if (!s) {
    s = {
      guildId,
      current: null,
      queue: [],
      volume: defaults?.volume ?? 80,
      paused: false,
      loopMode: "off",
      autoplay: false,
      is247: false,
      filter: "off",
      radioName: defaults?.radioName || "Merra Radio",
      accentColor: defaults?.accentColor || "#0EA5E9",
      voiceChannelId: null,
    };
    sessions.set(guildId, s);
  }
  return s;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  return `${m}:${String(rem).padStart(2, "0")}`;
}

export function parseTimeToSec(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  if (/^\d+$/.test(clean)) return Number(clean);
  const parts = clean.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function buildProgressBar(currentSec: number, totalSec: number, size = 14): string {
  if (!totalSec || totalSec <= 0) return "🔴 LIVE";
  const ratio = Math.min(1, Math.max(0, currentSec / totalSec));
  const pos = Math.round(ratio * (size - 1));
  let bar = "";
  for (let i = 0; i < size; i++) bar += i === pos ? "🔘" : "▬";
  return `${formatSec(currentSec)} ${bar} ${formatSec(totalSec)}`;
}

export function enqueueTrackInSession(
  guildId: string,
  track: Omit<QueuedTrack, "id">,
  opts?: { volume?: number; radioName?: string; accentColor?: string }
): { session: GuildMusicSession; startedNow: boolean; track: QueuedTrack } {
  const session = getOrCreateMusicSession(guildId, opts);
  if (opts?.volume) session.volume = Math.min(150, Math.max(1, opts.volume));
  if (opts?.radioName) session.radioName = opts.radioName;
  if (opts?.accentColor) session.accentColor = opts.accentColor;

  const full: QueuedTrack = {
    ...track,
    id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
  };
  if (!session.current) {
    session.current = full;
    session.paused = false;
    return { session, startedNow: true, track: full };
  }
  session.queue.push(full);
  return { session, startedNow: false, track: full };
}

export function skipTrackInSession(guildId: string): { session: GuildMusicSession; next: QueuedTrack | null } {
  const session = getOrCreateMusicSession(guildId);
  if (session.loopMode === "queue" && session.current) {
    session.queue.push(session.current);
  }
  session.current = session.queue.shift() ?? null;
  session.paused = false;
  return { session, next: session.current };
}

function buildPlayerButtons(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("music:ctrl:toggle").setEmoji("⏯️").setLabel("Play/Pause").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("music:ctrl:skip").setEmoji("⏭️").setLabel("Skip").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("music:ctrl:loop").setEmoji("🔁").setLabel("Loop").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("music:ctrl:shuffle").setEmoji("🔀").setLabel("Shuffle").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("music:ctrl:fav").setEmoji("❤️").setLabel("Favorite").setStyle(ButtonStyle.Success)
  );
}

export const musicModule: MerraModule = {
  id: "music",
  name: "Music & 24/7 Radio (100% Free)",
  description:
    "Full DisTube v5 + yt-dlp PO Token/Cookies/Proxy/StreamRelay + SoundCloud Fallback + LRCLIB Lyrics + 24/7 Radio (100% Gratis).",
  async onInit(ctx) {
    musicEngine = new MerraMusicEngine({
      client: ctx.client,
      getSession: getOrCreateMusicSession,
      listAllSessions: () => [...sessions.values()],
      logger: ctx.logger,
      dataDir: ctx.env.dataDir,
    });
  },
  async onShutdown() {
    if (musicEngine) {
      await musicEngine.destroy();
      musicEngine = null;
    }
  },
  events: [
    // Dual Prefix (Personal Prefix + Server Default Prefix) & Custom Profile Trigger!
    {
      name: Events.MessageCreate,
      moduleId: "music",
      async execute(ctx, message) {
        if (message.author.bot || !message.guild) return;
        const content = message.content.trim();
        if (!content) return;
        const cfg = ctx.db.getGuildConfig(message.guild.id, message.guild.name);
        const mCfg = cfg.phase3.music;
        const userPrefs = ctx.db.p3.getMusicUserPrefs(message.guild.id, message.author.id);

        // 1. Personal Custom Profile Trigger (single word, no prefix needed!)
        if (mCfg.allowCustomProfileTrigger && !content.includes(" ")) {
          const triggerOwnerId = ctx.db.p3.findUserByProfileTrigger(message.guild.id, content);
          if (triggerOwnerId) {
            const prof = ctx.db.p2.getProfile(message.guild.id, triggerOwnerId);
            const targetUser = await ctx.client.users.fetch(triggerOwnerId).catch(() => null);
            const lvl = ctx.db.p3.getLevelUser(message.guild.id, triggerOwnerId);
            const mp = ctx.db.p3.getMusicUserPrefs(message.guild.id, triggerOwnerId);
            const png = await renderProfileCardPng({
              config: cfg,
              displayName: prof?.displayName || targetUser?.username || "Member",
              username: prof?.username || targetUser?.username || "member",
              avatarUrl: targetUser?.displayAvatarURL({ extension: "png", size: 256 }),
              memberNumber: prof?.memberNumber ?? 1,
              bio: prof?.bio ?? "",
              introAnswers: prof?.introAnswers ?? {},
              badges: prof?.selectedBadges ?? [],
              headerAccent: mp.accentColor || prof?.headerAccent,
              bannerUrl: mp.bannerUrl,
              radioName: mp.radioName,
              levelSummary: {
                overallLevel: lvl.overallLevel,
                chatLevel: lvl.chatLevel,
                voiceLevel: lvl.voiceLevel,
                dailyStreak: lvl.dailyStreak,
              },
              musicStats: { songsPlayed: mp.songsPlayed, listenMinutes: Math.round(mp.listenSeconds / 60) },
              signature: prof?.customSignature,
            });
            await message.reply({ files: [new AttachmentBuilder(png, { name: "profile-card.png" })] }).catch(() => null);
            return;
          }
        }

        // 2. Check Personal Prefix first, then Server Default Prefix
        const prefixes = [
          mCfg.allowPersonalPrefix && userPrefs.personalPrefix ? userPrefs.personalPrefix : null,
          mCfg.defaultPrefix || "m!",
        ].filter(Boolean) as string[];

        const matchedPrefix = prefixes.find((p) => content.toLowerCase().startsWith(p.toLowerCase()));
        if (!matchedPrefix) return;

        const args = content.slice(matchedPrefix.length).trim().split(/\s+/);
        const cmd = (args.shift() || "").toLowerCase();
        const rest = args.join(" ").trim();
        const guildId = message.guild.id;

        if (cmd === "p" || cmd === "play") {
          if (!rest) {
            await message.reply(`🎵 Ketik \`${matchedPrefix}play <judul atau link lagu>\`!`);
            return;
          }
          const vc = message.member?.voice?.channel;
          if (!vc) {
            await message.reply("🔊 Masuk ke **Voice Channel** dulu ya sebelum memutar lagu!");
            return;
          }
          const playOpts = {
            volume: userPrefs.defaultVolume ?? mCfg.defaultVolume,
            radioName: userPrefs.radioName || mCfg.defaultRadioName,
            accentColor: userPrefs.accentColor || cfg.brand.primaryColor,
          };
          const hadCurrent = Boolean(getOrCreateMusicSession(guildId, playOpts).current);
          if (musicEngine) {
            const res = await musicEngine.play({
              voiceChannel: vc,
              textChannel: message.channel.isTextBased() && !message.channel.isDMBased() ? message.channel : null,
              member: message.member ?? undefined,
              query: rest,
              ...playOpts,
            });
            if (!res.ok) {
              await message.reply(`❌ Gagal memutar lagu: ${res.error}`);
              return;
            }
          }
          const session = getOrCreateMusicSession(guildId, playOpts);
          const track = session.current ?? session.queue[session.queue.length - 1];
          if (track) {
            ctx.db.p3.recordTrackPlay(guildId, message.author.id, message.author.username, track.title, track.url, track.durationSec);
            if (!hadCurrent && session.current) {
              const png = await renderNowPlayingCardPng({
                title: session.current.title,
                author: session.current.author,
                duration: formatSec(session.current.durationSec),
                requester: session.current.requesterName,
                radioName: session.radioName,
                accentColor: session.accentColor,
                volume: session.volume,
                loopMode: session.loopMode,
                is247: session.is247,
              });
              await message.reply({ files: [new AttachmentBuilder(png, { name: "now-playing.png" })], components: [buildPlayerButtons()] });
            } else {
              await message.reply(`➕ **${track.title}** masuk antrean #${session.queue.length}!`);
            }
          }
          return;
        }

        if (cmd === "np" || cmd === "nowplaying") {
          const s = getOrCreateMusicSession(guildId);
          if (!s.current) {
            await message.reply("📻 Tidak ada lagu yang sedang diputar.");
            return;
          }
          const elapsed = musicEngine ? musicEngine.getCurrentTimeSec(guildId) : 0;
          await message.reply(
            buildV2Card({
              accentColor: s.accentColor || "#0EA5E9",
              eyebrow: `📻 ${s.radioName}`,
              title: s.current.title,
              description:
                `🎤 **${s.current.author}** · Diminta oleh **${s.current.requesterName}**\n` +
                `${buildProgressBar(elapsed, s.current.durationSec)}`,
              components: [buildPlayerButtons()],
              footer: `🔊 ${s.volume}% · 🔁 ${s.loopMode} · ✨ Autoplay: ${s.autoplay ? "ON" : "OFF"} · ♾️ 24/7: ${s.is247 ? "ON" : "OFF"}`,
            }) as any
          );
          return;
        }

        if (cmd === "s" || cmd === "skip") {
          const next = musicEngine ? await musicEngine.skip(guildId) : skipTrackInSession(guildId).next;
          await message.reply(next ? `⏭️ Skip! Sekarang memutar: **${next.title}**` : "⏭️ Antrean selesai.");
          return;
        }

        if (cmd === "prev" || cmd === "previous") {
          const prev = musicEngine ? await musicEngine.previous(guildId) : null;
          await message.reply(prev ? `⏮️ Kembali ke lagu sebelumnya: **${prev.title}**` : "⏮️ Tidak ada lagu sebelumnya.");
          return;
        }

        if (cmd === "pause") {
          if (musicEngine) musicEngine.setPaused(guildId, true);
          else getOrCreateMusicSession(guildId).paused = true;
          await message.reply("⏸️ Musik dijeda.");
          return;
        }

        if (cmd === "resume") {
          if (musicEngine) musicEngine.setPaused(guildId, false);
          else getOrCreateMusicSession(guildId).paused = false;
          await message.reply("▶️ Musik dilanjutkan!");
          return;
        }

        if (cmd === "vol" || cmd === "volume") {
          const level = Number(rest);
          if (!Number.isFinite(level) || level < 1 || level > 150) {
            await message.reply(`🔊 Gunakan \`${matchedPrefix}vol <1-150>\`.`);
            return;
          }
          const applied = musicEngine ? musicEngine.setVolume(guildId, level) : (getOrCreateMusicSession(guildId).volume = Math.round(level));
          await message.reply(`🔊 Volume diatur ke **${applied}%**.`);
          return;
        }

        if (cmd === "loop") {
          const arg = rest.toLowerCase();
          const explicit = arg === "off" || arg === "track" || arg === "queue" ? arg : undefined;
          const mode = musicEngine
            ? musicEngine.cycleLoop(guildId, explicit)
            : (getOrCreateMusicSession(guildId).loopMode = explicit ?? "track");
          await message.reply(`🔁 Loop mode: **${mode.toUpperCase()}**`);
          return;
        }

        if (cmd === "shuffle") {
          if (musicEngine) await musicEngine.shuffle(guildId);
          await message.reply("🔀 Antrean berhasil diacak!");
          return;
        }

        if (cmd === "autoplay" || cmd === "ap") {
          const on = musicEngine ? musicEngine.toggleAutoplay(guildId) : (getOrCreateMusicSession(guildId).autoplay = !getOrCreateMusicSession(guildId).autoplay);
          await message.reply(on ? "✨ **Autoplay** AKTIF! Lagu serupa akan otomatis diputar." : "✨ Autoplay dimatikan.");
          return;
        }

        if (cmd === "clear") {
          const count = musicEngine ? musicEngine.clearQueue(guildId) : 0;
          await message.reply(`🧹 Menghapus **${count}** lagu dari antrean.`);
          return;
        }

        if (cmd === "join") {
          const vc = message.member?.voice?.channel;
          if (!vc) {
            await message.reply("🔊 Masuk ke Voice Channel dulu ya!");
            return;
          }
          if (musicEngine) await musicEngine.join(vc);
          await message.reply(`🔊 Bergabung ke **${vc.name}**!`);
          return;
        }

        if (cmd === "ly" || cmd === "lyrics") {
          const s = getOrCreateMusicSession(guildId);
          const query = rest || s.current?.title;
          if (!query) {
            await message.reply(`📝 Ketik \`${matchedPrefix}lyrics <judul lagu>\` atau putar lagu dulu.`);
            return;
          }
          const found = await findSongLyrics(query, rest ? "" : s.current?.author);
          if (!found) {
            await message.reply(`❌ Lirik untuk **${query}** tidak ditemukan di LRCLIB.`);
            return;
          }
          await message.reply(
            buildV2Card({
              accentColor: s.accentColor || "#0EA5E9",
              eyebrow: "📝 LRCLIB Lyrics · 100% Free",
              title: `${found.title} — ${found.artist}`,
              description: found.lyrics.slice(0, 3400),
              footer: `Sumber: ${found.source}`,
            }) as any
          );
          return;
        }

        if (cmd === "q" || cmd === "queue") {
          const s = getOrCreateMusicSession(guildId);
          const lines = [
            s.current ? `▶️ **Sekarang:** ${s.current.title} (${s.current.requesterName})` : "Tidak ada lagu yang diputar.",
            ...s.queue.slice(0, 10).map((t, i) => `${i + 1}. ${t.title} — *${t.requesterName}*`),
          ];
          await message.reply(lines.join("\n"));
          return;
        }

        if (cmd === "247") {
          const s = getOrCreateMusicSession(guildId);
          s.is247 = !s.is247;
          await message.reply(s.is247 ? "♾️ Mode **24/7 Radio** aktif (100% gratis)!" : "⏹️ Mode 24/7 dimatikan.");
          return;
        }

        if (cmd === "stop") {
          if (musicEngine) await musicEngine.stop(guildId);
          else {
            const s = getOrCreateMusicSession(guildId);
            s.current = null;
            s.queue = [];
            s.paused = false;
          }
          await message.reply("⏹️ Pemutar musik dihentikan & antrean dikosongkan.");
        }
      },
    },
  ],
  commands: [
    // /play — 100% Free Music Player (Live DisTube v5 Audio Engine)
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("play")
        .setDescription("🎵 Putar lagu YouTube/Spotify/SoundCloud (100% Gratis)")
        .addStringOption((o) => o.setName("lagu").setDescription("Judul lagu atau link YouTube/Spotify/SoundCloud").setRequired(true)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const member = interaction.member as GuildMember | null;
        const vc = member?.voice?.channel;
        if (!vc) {
          await interaction.reply(
            buildV2Card({
              accentColor: "#EF4444",
              title: "🔊 Voice Channel Dibutuhkan",
              description: "Masuk ke **Voice Channel** dulu ya sebelum memutar lagu!",
              ephemeral: true,
            })
          );
          return;
        }
        await interaction.deferReply();
        const query = interaction.options.getString("lagu", true).trim();
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const mCfg = cfg.phase3.music;
        const userPrefs = ctx.db.p3.getMusicUserPrefs(interaction.guild.id, interaction.user.id);
        const playOpts = {
          volume: userPrefs.defaultVolume ?? mCfg.defaultVolume,
          radioName: userPrefs.radioName || mCfg.defaultRadioName,
          accentColor: userPrefs.accentColor || cfg.brand.primaryColor,
        };
        const hadCurrent = Boolean(getOrCreateMusicSession(interaction.guild.id, playOpts).current);

        if (musicEngine) {
          const res = await musicEngine.play({
            voiceChannel: vc,
            textChannel: interaction.channel && !interaction.channel.isDMBased() ? interaction.channel : null,
            member: member ?? undefined,
            query,
            ...playOpts,
          });
          if (!res.ok) {
            await interaction.editReply(
              buildV2Card({
                accentColor: "#EF4444",
                title: "❌ Gagal Memutar Lagu",
                description: res.error || "Terjadi kesalahan pada audio stream.",
              }) as any
            );
            return;
          }
        }

        const session = getOrCreateMusicSession(interaction.guild.id, playOpts);
        const track = session.current ?? session.queue[session.queue.length - 1];
        if (!track) {
          await interaction.editReply({ content: "❌ Lagu tidak ditemukan." });
          return;
        }
        ctx.db.p3.recordTrackPlay(interaction.guild.id, interaction.user.id, interaction.user.username, track.title, track.url, track.durationSec);

        if (!hadCurrent && session.current) {
          const png = await renderNowPlayingCardPng({
            title: session.current.title,
            author: session.current.author,
            duration: formatSec(session.current.durationSec),
            requester: session.current.requesterName,
            radioName: session.radioName,
            accentColor: session.accentColor,
            volume: session.volume,
            loopMode: session.loopMode,
            is247: session.is247,
          });
          await interaction.editReply({
            files: [new AttachmentBuilder(png, { name: "now-playing.png" })],
            components: [buildPlayerButtons()],
          });
        } else {
          await interaction.editReply(
            buildV2Card({
              accentColor: session.accentColor || "#0EA5E9",
              eyebrow: `📻 ${session.radioName}`,
              title: "➕ Ditambahkan ke Antrean",
              description: `**${track.title}**\nPosisi antrean: **#${session.queue.length}** · Durasi: \`${formatSec(track.durationSec)}\``,
              footer: `Diminta oleh ${interaction.user.username}`,
            }) as any
          );
        }
      },
    },
    // /nowplaying
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("nowplaying")
        .setDescription("🎧 Lihat lagu yang sedang diputar beserta progress bar"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const s = getOrCreateMusicSession(interaction.guild.id);
        if (!s.current) {
          await interaction.reply(
            buildV2Card({
              accentColor: "#64748B",
              title: "📻 Tidak Ada Lagu Aktif",
              description: "Belum ada lagu yang sedang diputar. Gunakan `/play` untuk memulai!",
              ephemeral: true,
            })
          );
          return;
        }
        const elapsed = musicEngine ? musicEngine.getCurrentTimeSec(interaction.guild.id) : 0;
        await interaction.reply(
          buildV2Card({
            accentColor: s.accentColor || "#0EA5E9",
            eyebrow: `📻 ${s.radioName} · Now Playing`,
            title: s.current.title,
            description:
              `🎤 **${s.current.author}** · Diminta oleh **${s.current.requesterName}**\n\n` +
              `${buildProgressBar(elapsed, s.current.durationSec)}`,
            fields: [
              { name: "Volume & Loop", value: `🔊 ${s.volume}% · 🔁 ${s.loopMode.toUpperCase()}` },
              { name: "Mode", value: `✨ Autoplay: ${s.autoplay ? "ON" : "OFF"} · ♾️ 24/7: ${s.is247 ? "ON" : "OFF"} · 🎛️ ${s.filter}` },
            ],
            components: [buildPlayerButtons()],
            footer: s.current.url || "100% Free Music Radio",
          })
        );
      },
    },
    // /search — Interactive YouTube search with dropdown picker
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("search")
        .setDescription("🔎 Cari lagu YouTube dan pilih langsung dari daftar")
        .addStringOption((o) => o.setName("query").setDescription("Kata kunci pencarian lagu").setRequired(true)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const query = interaction.options.getString("query", true).trim();
        const results = await searchYouTubeTracks(query, 5, interaction.guild.id).catch(() => []);
        if (!results.length) {
          await interaction.editReply(
            buildV2Card({
              accentColor: "#EF4444",
              title: "🔎 Tidak Ditemukan",
              description: `Tidak ada hasil pencarian untuk **${query}**. Coba kata kunci lain atau pakai link langsung di \`/play\`.`,
            }) as any
          );
          return;
        }
        const cacheKey = `${interaction.guild.id}:${interaction.user.id}`;
        searchCache.set(cacheKey, { results, expiresAt: Date.now() + 5 * 60_000 });
        const menu = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId("music:search:pick")
            .setPlaceholder("Pilih lagu untuk langsung diputar...")
            .addOptions(
              results.map((r, i) => ({
                label: r.title.slice(0, 95),
                description: `${r.author.slice(0, 50)} · ${formatSec(r.durationSec)}`,
                value: String(i),
              }))
            )
        );
        await interaction.editReply(
          buildV2Card({
            accentColor: "#0EA5E9",
            eyebrow: "🔎 YouTube Search",
            title: `Hasil untuk "${query}"`,
            description: results
              .map((r, i) => `**${i + 1}.** ${r.title} — *${r.author}* (\`${formatSec(r.durationSec)}\`)`)
              .join("\n"),
            components: [menu],
            footer: "Pilih salah satu lagu di menu bawah untuk langsung diputar.",
          }) as any
        );
      },
    },
    // /lyrics — LRCLIB free lyrics lookup
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("lyrics")
        .setDescription("📝 Cari lirik lagu yang sedang diputar atau berdasarkan judul (LRCLIB)")
        .addStringOption((o) => o.setName("judul").setDescription("Judul lagu opsional (kosongkan untuk lagu yang sedang diputar)")),
      async execute(interaction) {
        if (!interaction.guild) return;
        const s = getOrCreateMusicSession(interaction.guild.id);
        const inputTitle = interaction.options.getString("judul")?.trim();
        const targetTitle = inputTitle || s.current?.title;
        if (!targetTitle) {
          await interaction.reply(
            buildV2Card({
              accentColor: "#F59E0B",
              title: "📝 Judul Dibutuhkan",
              description: "Tidak ada lagu yang sedang diputar. Masukkan opsi `judul` untuk mencari lirik.",
              ephemeral: true,
            })
          );
          return;
        }
        await interaction.deferReply();
        const found = await findSongLyrics(targetTitle, inputTitle ? "" : s.current?.author);
        if (!found) {
          await interaction.editReply(
            buildV2Card({
              accentColor: "#EF4444",
              title: "📝 Lirik Tidak Ditemukan",
              description: `Maaf, lirik untuk **${targetTitle}** tidak ditemukan di database LRCLIB.`,
            }) as any
          );
          return;
        }
        await interaction.editReply(
          buildV2Card({
            accentColor: s.accentColor || "#0EA5E9",
            eyebrow: "📝 LRCLIB Lyrics · 100% Free",
            title: `${found.title} — ${found.artist}`,
            description: found.lyrics.slice(0, 3500),
            footer: `Sumber: ${found.source}`,
          }) as any
        );
      },
    },
    // /queue
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("queue").setDescription("📜 Lihat daftar antrean lagu & status 24/7 Radio"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const s = getOrCreateMusicSession(interaction.guild.id);
        await interaction.reply(
          buildV2Card({
            accentColor: s.accentColor || "#0EA5E9",
            eyebrow: "100% Free Music Radio",
            title: `📻 ${s.radioName} · Queue`,
            description:
              (s.current ? `▶️ **Now Playing:** ${s.current.title} (${s.current.requesterName})\n\n` : "Tidak ada lagu yang diputar.\n\n") +
              (s.queue.length
                ? s.queue.slice(0, 12).map((t, i) => `**${i + 1}.** ${t.title} — *${t.requesterName}*`).join("\n")
                : "_Antrean kosong_"),
            components: [buildPlayerButtons()],
            footer: `🔊 ${s.volume}% · 🔁 ${s.loopMode} · ✨ Autoplay: ${s.autoplay ? "ON" : "OFF"} · ♾️ 24/7: ${s.is247 ? "ON" : "OFF"}`,
          })
        );
      },
    },
    // /pause
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("pause").setDescription("⏸️ Jeda lagu yang sedang diputar"),
      async execute(interaction) {
        if (!interaction.guild) return;
        if (musicEngine) musicEngine.setPaused(interaction.guild.id, true);
        else getOrCreateMusicSession(interaction.guild.id).paused = true;
        await interaction.reply(
          buildV2Card({ accentColor: "#F59E0B", title: "⏸️ Musik Dijeda", description: "Gunakan `/resume` untuk melanjutkan pemutaran." })
        );
      },
    },
    // /resume
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("resume").setDescription("▶️ Lanjutkan lagu yang dijeda"),
      async execute(interaction) {
        if (!interaction.guild) return;
        if (musicEngine) musicEngine.setPaused(interaction.guild.id, false);
        else getOrCreateMusicSession(interaction.guild.id).paused = false;
        await interaction.reply(
          buildV2Card({ accentColor: "#10B981", title: "▶️ Musik Dilanjutkan", description: "Pemutaran audio kembali berjalan." })
        );
      },
    },
    // /skip
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("skip").setDescription("⏭️ Lewati lagu yang sedang diputar"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const next = musicEngine ? await musicEngine.skip(interaction.guild.id) : skipTrackInSession(interaction.guild.id).next;
        await interaction.reply(
          buildV2Card({
            accentColor: "#0EA5E9",
            title: "⏭️ Lagu Dilewati",
            description: next ? `Sekarang memutar: **${next.title}**` : "Antrean selesai.",
          })
        );
      },
    },
    // /previous
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("previous").setDescription("⏮️ Putar ulang lagu sebelumnya"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const prev = musicEngine ? await musicEngine.previous(interaction.guild.id) : null;
        await interaction.reply(
          buildV2Card({
            accentColor: prev ? "#0EA5E9" : "#64748B",
            title: prev ? "⏮️ Lagu Sebelumnya" : "⏮️ Tidak Ada Riwayat",
            description: prev ? `Kembali memutar: **${prev.title}**` : "Belum ada lagu sebelumnya di sesi ini.",
            ephemeral: !prev,
          })
        );
      },
    },
    // /stop
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("stop").setDescription("⏹️ Hentikan pemutar musik & kosongkan antrean"),
      async execute(interaction) {
        if (!interaction.guild) return;
        if (musicEngine) await musicEngine.stop(interaction.guild.id);
        else {
          const s = getOrCreateMusicSession(interaction.guild.id);
          s.current = null;
          s.queue = [];
          s.paused = false;
        }
        await interaction.reply(
          buildV2Card({ accentColor: "#EF4444", title: "⏹️ Pemutar Dihentikan", description: "Musik dihentikan dan seluruh antrean dikosongkan." })
        );
      },
    },
    // /join
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("join").setDescription("🔊 Hubungkan bot ke Voice Channel kamu"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const vc = (interaction.member as GuildMember | null)?.voice?.channel;
        if (!vc) {
          await interaction.reply(
            buildV2Card({
              accentColor: "#EF4444",
              title: "🔊 Voice Channel Dibutuhkan",
              description: "Masuk ke Voice Channel terlebih dahulu!",
              ephemeral: true,
            })
          );
          return;
        }
        if (musicEngine) await musicEngine.join(vc);
        await interaction.reply(
          buildV2Card({ accentColor: "#10B981", title: "🔊 Terhubung ke Voice", description: `Bot bergabung ke **${vc.name}**!` })
        );
      },
    },
    // /volume
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("volume")
        .setDescription("🔊 Atur volume pemutar musik (1–150%)")
        .addIntegerOption((o) => o.setName("level").setDescription("Persentase volume (1–150)").setMinValue(1).setMaxValue(150).setRequired(true)),
      async execute(interaction) {
        if (!interaction.guild) return;
        const level = interaction.options.getInteger("level", true);
        const applied = musicEngine ? musicEngine.setVolume(interaction.guild.id, level) : (getOrCreateMusicSession(interaction.guild.id).volume = level);
        await interaction.reply(
          buildV2Card({ accentColor: "#0EA5E9", title: `🔊 Volume: ${applied}%`, description: `Volume pemutar diatur ke **${applied}%**.` })
        );
      },
    },
    // /seek
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("seek")
        .setDescription("⏩ Lompat ke detik/menit tertentu di lagu saat ini")
        .addStringOption((o) => o.setName("waktu").setDescription("Format mm:ss atau detik (contoh: 1:30 atau 90)").setRequired(true)),
      async execute(interaction) {
        if (!interaction.guild) return;
        const raw = interaction.options.getString("waktu", true);
        const sec = parseTimeToSec(raw);
        if (sec === null) {
          await interaction.reply(
            buildV2Card({ accentColor: "#EF4444", title: "⏩ Format Tidak Valid", description: "Gunakan format `mm:ss` (misal `1:30`) atau angka detik (`90`).", ephemeral: true })
          );
          return;
        }
        const ok = musicEngine ? await musicEngine.seek(interaction.guild.id, sec) : false;
        await interaction.reply(
          buildV2Card({
            accentColor: ok ? "#0EA5E9" : "#EF4444",
            title: ok ? `⏩ Seek ke ${formatSec(sec)}` : "⏩ Seek Gagal",
            description: ok ? `Melompat ke posisi **${formatSec(sec)}**.` : "Tidak ada lagu yang sedang diputar.",
            ephemeral: !ok,
          })
        );
      },
    },
    // /loop
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("loop")
        .setDescription("🔁 Atur mode pengulangan lagu atau antrean")
        .addStringOption((o) =>
          o
            .setName("mode")
            .setDescription("Mode loop")
            .addChoices(
              { name: "Off (Mati)", value: "off" },
              { name: "🔂 Track (Ulang Lagu)", value: "track" },
              { name: "🔁 Queue (Ulang Antrean)", value: "queue" }
            )
            .setRequired(true)
        ),
      async execute(interaction) {
        if (!interaction.guild) return;
        const mode = interaction.options.getString("mode", true) as "off" | "track" | "queue";
        const applied = musicEngine ? musicEngine.cycleLoop(interaction.guild.id, mode) : (getOrCreateMusicSession(interaction.guild.id).loopMode = mode);
        await interaction.reply(
          buildV2Card({ accentColor: "#0EA5E9", title: `🔁 Loop: ${applied.toUpperCase()}`, description: `Mode pengulangan diatur ke **${applied.toUpperCase()}**.` })
        );
      },
    },
    // /shuffle
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("shuffle").setDescription("🔀 Acak urutan lagu di dalam antrean"),
      async execute(interaction) {
        if (!interaction.guild) return;
        if (musicEngine) await musicEngine.shuffle(interaction.guild.id);
        await interaction.reply(
          buildV2Card({ accentColor: "#0EA5E9", title: "🔀 Antrean Diacak", description: "Urutan lagu dalam antrean telah diacak!" })
        );
      },
    },
    // /autoplay
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("autoplay").setDescription("✨ Aktifkan/matikan Autoplay lagu terkait otomatis"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const on = musicEngine
          ? musicEngine.toggleAutoplay(interaction.guild.id)
          : (getOrCreateMusicSession(interaction.guild.id).autoplay = !getOrCreateMusicSession(interaction.guild.id).autoplay);
        await interaction.reply(
          buildV2Card({
            accentColor: on ? "#10B981" : "#64748B",
            title: on ? "✨ Autoplay AKTIF" : "✨ Autoplay Dimatikan",
            description: on ? "Bot akan otomatis memutar lagu serupa saat antrean habis." : "Autoplay dinonaktifkan.",
          })
        );
      },
    },
    // /jump
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("jump")
        .setDescription("🦘 Lompat langsung ke posisi lagu tertentu di antrean")
        .addIntegerOption((o) => o.setName("posisi").setDescription("Nomor urut lagu di /queue").setMinValue(1).setRequired(true)),
      async execute(interaction) {
        if (!interaction.guild) return;
        const pos = interaction.options.getInteger("posisi", true);
        const song = musicEngine ? await musicEngine.jump(interaction.guild.id, pos) : null;
        await interaction.reply(
          buildV2Card({
            accentColor: song ? "#0EA5E9" : "#EF4444",
            title: song ? `🦘 Melompat ke #${pos}` : "🦘 Posisi Tidak Valid",
            description: song ? `Sekarang memutar: **${song.title}**` : "Nomor antrean tidak ditemukan.",
            ephemeral: !song,
          })
        );
      },
    },
    // /move
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("move")
        .setDescription("↕️ Pindahkan posisi lagu di dalam antrean")
        .addIntegerOption((o) => o.setName("dari").setDescription("Posisi awal di antrean").setMinValue(1).setRequired(true))
        .addIntegerOption((o) => o.setName("ke").setDescription("Posisi tujuan di antrean").setMinValue(1).setRequired(true)),
      async execute(interaction) {
        if (!interaction.guild) return;
        const from = interaction.options.getInteger("dari", true);
        const to = interaction.options.getInteger("ke", true);
        const ok = musicEngine ? musicEngine.moveTrack(interaction.guild.id, from, to) : false;
        await interaction.reply(
          buildV2Card({
            accentColor: ok ? "#0EA5E9" : "#EF4444",
            title: ok ? "↕️ Lagu Dipindahkan" : "↕️ Gagal Memindahkan",
            description: ok ? `Lagu posisi **#${from}** dipindahkan ke **#${to}**.` : "Posisi antrean tidak valid.",
            ephemeral: !ok,
          })
        );
      },
    },
    // /remove
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("remove")
        .setDescription("🗑️ Hapus satu lagu dari antrean berdasarkan nomor")
        .addIntegerOption((o) => o.setName("posisi").setDescription("Nomor urut lagu di /queue").setMinValue(1).setRequired(true)),
      async execute(interaction) {
        if (!interaction.guild) return;
        const pos = interaction.options.getInteger("posisi", true);
        const removed = musicEngine ? musicEngine.removeTrack(interaction.guild.id, pos) : null;
        await interaction.reply(
          buildV2Card({
            accentColor: removed ? "#F59E0B" : "#EF4444",
            title: removed ? "🗑️ Lagu Dihapus" : "🗑️ Tidak Ditemukan",
            description: removed ? `Menghapus **${removed.title}** dari antrean.` : "Nomor antrean tidak ditemukan.",
            ephemeral: !removed,
          })
        );
      },
    },
    // /clear
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("clear").setDescription("🧹 Kosongkan antrean tanpa menghentikan lagu saat ini"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const count = musicEngine ? musicEngine.clearQueue(interaction.guild.id) : 0;
        await interaction.reply(
          buildV2Card({ accentColor: "#F59E0B", title: "🧹 Antrean Dikosongkan", description: `Menghapus **${count}** lagu dari antrean.` })
        );
      },
    },
    // /grab — DM current track info
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("grab").setDescription("📩 Kirim info & link lagu yang sedang diputar ke DM kamu"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const s = getOrCreateMusicSession(interaction.guild.id);
        if (!s.current) {
          await interaction.reply(
            buildV2Card({ accentColor: "#64748B", title: "📩 Tidak Ada Lagu", description: "Tidak ada lagu yang sedang diputar.", ephemeral: true })
          );
          return;
        }
        try {
          await interaction.user.send(
            buildV2Card({
              accentColor: s.accentColor || "#0EA5E9",
              eyebrow: `📩 Grabbed from ${interaction.guild.name}`,
              title: s.current.title,
              description: `🎤 **${s.current.author}** · Durasi: \`${formatSec(s.current.durationSec)}\`\n🔗 ${s.current.url || "-"}`,
            }) as any
          );
          await interaction.reply(
            buildV2Card({ accentColor: "#10B981", title: "📩 Terkirim ke DM!", description: `Info lagu **${s.current.title}** sudah dikirim ke DM kamu.`, ephemeral: true })
          );
        } catch {
          await interaction.reply(
            buildV2Card({ accentColor: "#EF4444", title: "📩 Gagal Kirim DM", description: "Pastikan pengaturan DM server kamu terbuka ya!", ephemeral: true })
          );
        }
      },
    },
    // /sleep — Sleep timer
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("sleep")
        .setDescription("🌙 Atur Sleep Timer untuk menghentikan musik otomatis")
        .addIntegerOption((o) =>
          o.setName("menit").setDescription("Durasi dalam menit (isi 0 untuk membatalkan)").setMinValue(0).setMaxValue(720).setRequired(true)
        ),
      async execute(interaction) {
        if (!interaction.guild) return;
        const mins = interaction.options.getInteger("menit", true);
        const res = musicEngine ? musicEngine.setSleepTimer(interaction.guild.id, mins) : { active: false };
        await interaction.reply(
          buildV2Card({
            accentColor: res.active ? "#6366F1" : "#64748B",
            title: res.active ? `🌙 Sleep Timer: ${mins} Menit` : "🌙 Sleep Timer Dimatikan",
            description: res.active && res.endsAt
              ? `Musik akan otomatis berhenti <t:${Math.floor(res.endsAt / 1000)}:R>.`
              : "Sleep timer dibatalkan.",
          })
        );
      },
    },
    // /voicestatus — Toggle Voice Channel status
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("voicestatus")
        .setDescription("🏷️ Tampilkan/sembunyikan judul lagu di status Voice Channel")
        .addBooleanOption((o) => o.setName("aktif").setDescription("Aktifkan status otomatis di Voice Channel").setRequired(true)),
      async execute(interaction) {
        if (!interaction.guild) return;
        const enabled = interaction.options.getBoolean("aktif", true);
        if (musicEngine) musicEngine.setVoiceStatusEnabled(interaction.guild.id, enabled);
        await interaction.reply(
          buildV2Card({
            accentColor: enabled ? "#10B981" : "#64748B",
            title: enabled ? "🏷️ Voice Status AKTIF" : "🏷️ Voice Status Dimatikan",
            description: enabled
              ? "Judul lagu yang diputar akan otomatis muncul di status Voice Channel."
              : "Status Voice Channel dinonaktifkan & dibersihkan.",
          })
        );
      },
    },
    // /247 — 100% Free 24/7 Radio toggle
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("247").setDescription("♾️ Aktifkan/matikan mode 24/7 Radio (100% Gratis)"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const s = getOrCreateMusicSession(interaction.guild.id);
        s.is247 = !s.is247;
        await interaction.reply(
          buildV2Card({
            accentColor: s.is247 ? "#10B981" : "#64748B",
            title: s.is247 ? "♾️ Mode 24/7 Radio AKTIF" : "⏹️ Mode 24/7 Radio Dimatikan",
            description: s.is247
              ? "100% gratis! Bot akan tetap stand-by di Voice Channel tanpa keluar otomatis."
              : "Bot akan keluar otomatis saat antrean selesai.",
          })
        );
      },
    },
    // /filter — 100% Free Audio Filters
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("filter")
        .setDescription("🎛️ Pasang audio filter (Bassboost, Nightcore, Lo-Fi, Slowed — Gratis)")
        .addStringOption((o) =>
          o
            .setName("preset")
            .setDescription("Pilih filter audio")
            .addChoices(
              { name: "Off (Normal)", value: "off" },
              { name: "🔊 Bassboost", value: "bassboost" },
              { name: "⚡ Nightcore", value: "nightcore" },
              { name: "🌊 Vaporwave", value: "vaporwave" },
              { name: "☕ Lo-Fi Cozy", value: "lofi" },
              { name: "🐢 Slowed + Reverb", value: "slowed" },
              { name: "✨ Treble Boost", value: "treble" },
              { name: "🎧 8D Surround", value: "8d" }
            )
            .setRequired(true)
        ),
      async execute(interaction) {
        if (!interaction.guild) return;
        const preset = interaction.options.getString("preset", true);
        if (musicEngine) musicEngine.setFilter(interaction.guild.id, preset);
        else getOrCreateMusicSession(interaction.guild.id).filter = preset;
        await interaction.reply(
          buildV2Card({
            accentColor: "#8B5CF6",
            title: `🎛️ Filter: ${preset.toUpperCase()}`,
            description: `Audio filter diatur ke **${preset.toUpperCase()}** (100% gratis).`,
          })
        );
      },
    },
    // /favorite — Personal Favorite Songs
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("favorite")
        .setDescription("❤️ Kelola daftar lagu favorit pribadimu")
        .addSubcommand((sub) => sub.setName("list").setDescription("Lihat daftar lagu favoritmu"))
        .addSubcommand((sub) => sub.setName("add").setDescription("Simpan lagu yang sedang diputar ke favorit"))
        .addSubcommand((sub) =>
          sub
            .setName("play")
            .setDescription("Putar lagu dari daftar favoritmu")
            .addIntegerOption((o) => o.setName("nomor").setDescription("Nomor urut di /favorite list").setMinValue(1).setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const sub = interaction.options.getSubcommand();
        if (sub === "add") {
          const s = getOrCreateMusicSession(interaction.guild.id);
          if (!s.current) {
            await interaction.reply(
              buildV2Card({ accentColor: "#64748B", title: "❤️ Tidak Ada Lagu", description: "Tidak ada lagu yang sedang diputar.", ephemeral: true })
            );
            return;
          }
          ctx.db.p3.addMusicFavorite(interaction.guild.id, interaction.user.id, s.current.title, s.current.url, s.current.author, s.current.durationSec);
          await interaction.reply(
            buildV2Card({ accentColor: "#EC4899", title: "❤️ Disimpan ke Favorit", description: `**${s.current.title}** ditambahkan ke daftar favoritmu!`, ephemeral: true })
          );
          return;
        }
        const favs = ctx.db.p3.listMusicFavorites(interaction.guild.id, interaction.user.id);
        if (sub === "list") {
          await interaction.reply(
            buildV2Card({
              accentColor: "#EC4899",
              eyebrow: "❤️ Personal Favorites",
              title: `Lagu Favorit ${interaction.user.username}`,
              description: favs.length
                ? favs.slice(0, 15).map((f, i) => `**${i + 1}.** ${f.title} — *${f.author || "Audio"}* (\`${formatSec(f.durationSec)}\`)`).join("\n")
                : "_Belum ada lagu favorit. Klik tombol ❤️ atau pakai `/favorite add`!_",
              ephemeral: true,
            })
          );
          return;
        }
        const num = interaction.options.getInteger("nomor", true);
        const picked = favs[num - 1];
        if (!picked) {
          await interaction.reply(
            buildV2Card({ accentColor: "#EF4444", title: "❤️ Nomor Tidak Ditemukan", description: "Periksa daftar favoritmu dengan `/favorite list`.", ephemeral: true })
          );
          return;
        }
        const vc = (interaction.member as GuildMember | null)?.voice?.channel;
        if (!vc) {
          await interaction.reply(
            buildV2Card({ accentColor: "#EF4444", title: "🔊 Voice Channel Dibutuhkan", description: "Masuk ke Voice Channel dulu ya!", ephemeral: true })
          );
          return;
        }
        await interaction.deferReply();
        if (musicEngine) {
          const res = await musicEngine.play({
            voiceChannel: vc,
            textChannel: interaction.channel && !interaction.channel.isDMBased() ? interaction.channel : null,
            member: (interaction.member as GuildMember | null) ?? undefined,
            query: picked.url || picked.title,
          });
          if (!res.ok) {
            await interaction.editReply(buildV2Card({ accentColor: "#EF4444", title: "❌ Gagal Memutar", description: res.error || "Error." }) as any);
            return;
          }
        }
        await interaction.editReply(
          buildV2Card({ accentColor: "#EC4899", title: "❤️ Memutar Lagu Favorit", description: `**${picked.title}** ditambahkan ke pemutar!` }) as any
        );
      },
    },
    // /history — Recent played tracks
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("history").setDescription("🕒 Lihat 10 lagu terakhir yang diputar di server ini"),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const rows = ctx.db.p3.listMusicHistory(interaction.guild.id, 10);
        await interaction.reply(
          buildV2Card({
            accentColor: "#0EA5E9",
            eyebrow: "🕒 Server Music History",
            title: "Riwayat Pemutaran Terakhir",
            description: rows.length
              ? rows.map((r, i) => `**${i + 1}.** ${r.title} — *${r.username}* (\`${formatSec(r.durationSec)}\`)`).join("\n")
              : "_Belum ada riwayat pemutaran lagu._",
          })
        );
      },
    },
    // /prefix — Both Personal Member Prefix & Server Default Prefix!
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("prefix")
        .setDescription("⌨️ Atur prefix pribadimu sendiri atau prefix default server")
        .addSubcommand((sub) =>
          sub
            .setName("pribadi")
            .setDescription("Atur prefix pribadimu sendiri (misal: z!, ., ?, a! — atau 'reset')")
            .addStringOption((o) => o.setName("simbol").setDescription("Prefix barumu (1–8 karakter) atau 'reset'").setRequired(true).setMaxLength(8))
        )
        .addSubcommand((sub) =>
          sub
            .setName("server")
            .setDescription("Atur prefix default server (Admin)")
            .addStringOption((o) => o.setName("simbol").setDescription("Prefix default server (1–8 karakter)").setRequired(true).setMaxLength(8))
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const sub = interaction.options.getSubcommand();
        const raw = interaction.options.getString("simbol", true).trim();

        if (sub === "server") {
          const member = interaction.member as GuildMember | null;
          if (!member?.permissions.has(PermissionFlagsBits.ManageGuild)) {
            await interaction.reply({ content: "Hanya admin yang bisa mengubah prefix default server.", flags: MessageFlags.Ephemeral });
            return;
          }
          ctx.db.saveGuildConfig({
            ...cfg,
            phase3: { ...cfg.phase3, music: { ...cfg.phase3.music, defaultPrefix: raw } },
          });
          ctx.broadcastConfigUpdate(interaction.guild.id);
          await interaction.reply({ content: `⌨️ Prefix default server diubah menjadi **\`${raw}\`**!`, flags: MessageFlags.Ephemeral });
          return;
        }

        if (raw.toLowerCase() === "reset") {
          ctx.db.p3.upsertMusicUserPrefs(interaction.guild.id, interaction.user.id, { personalPrefix: null });
          await interaction.reply({
            content: `⌨️ Prefix pribadimu direset. Sekarang menggunakan prefix default server (**\`${cfg.phase3.music.defaultPrefix}\`**).`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        ctx.db.p3.upsertMusicUserPrefs(interaction.guild.id, interaction.user.id, { personalPrefix: raw });
        await interaction.reply({
          content: `⌨️ Prefix pribadimu diatur ke **\`${raw}\`**! Sekarang kamu bisa ketik \`${raw}play\`, \`${raw}skip\`, \`${raw}queue\`, dll.`,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    // /card-style — 100% Free Unified Profile Card & Music Player Customization
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("card-style")
        .setDescription("🎨 Atur Banner, Warna, Nama Radio, Volume & Trigger Kartu Profil (Gratis)")
        .addStringOption((o) => o.setName("warna").setDescription("Hex warna aksen (juga mewarnai panel musik!), misal #38BDF8"))
        .addStringOption((o) => o.setName("banner_url").setDescription("Link gambar latar/banner https://... (atau 'reset')"))
        .addStringOption((o) => o.setName("nama_radio").setDescription("Nama Radio Pribadimu (misal: Naya FM)").setMaxLength(32))
        .addIntegerOption((o) => o.setName("volume").setDescription("Default volume awal (1–150%)").setMinValue(1).setMaxValue(150))
        .addStringOption((o) => o.setName("trigger").setDescription("Kata unik di chat untuk memunculkan kartu profilmu (tanpa spasi)").setMaxLength(24)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const warna = interaction.options.getString("warna")?.trim();
        const banner = interaction.options.getString("banner_url")?.trim();
        const radio = interaction.options.getString("nama_radio")?.trim();
        const vol = interaction.options.getInteger("volume");
        const trigger = interaction.options.getString("trigger")?.trim().toLowerCase();

        const patch: Parameters<typeof ctx.db.p3.upsertMusicUserPrefs>[2] = {};
        if (warna) patch.accentColor = /^#[0-9a-fA-F]{6}$/.test(warna) ? warna : undefined;
        if (banner) patch.bannerUrl = banner.toLowerCase() === "reset" ? null : banner;
        if (radio) patch.radioName = radio.toLowerCase() === "reset" ? null : radio;
        if (vol !== null) patch.defaultVolume = vol;
        if (trigger) {
          patch.profileTrigger = trigger === "reset" ? null : trigger.replace(/[^a-z0-9_!-]/g, "");
        }

        const updated = ctx.db.p3.upsertMusicUserPrefs(interaction.guild.id, interaction.user.id, patch);
        await interaction.reply(
          buildV2Card({
            accentColor: updated.accentColor || "#0EA5E9",
            eyebrow: "🎨 100% Free Customization",
            title: "Gaya Kartu Profil & Radio Tersimpan",
            description:
              `• Warna Aksen: \`${updated.accentColor || "Default"}\`\n` +
              `• Nama Radio: **${updated.radioName || "Default"}**\n` +
              `• Volume Awal: **${updated.defaultVolume ?? 80}%**\n` +
              `• Custom Trigger Chat: \`${updated.profileTrigger || "Belum diatur"}\``,
            ephemeral: true,
          })
        );
      },
    },
  ],
  buttons: [
    {
      customId: "music:ctrl:",
      matchPrefix: true,
      moduleId: "music",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const action = interaction.customId.split(":")[2];
        const s = getOrCreateMusicSession(interaction.guild.id);
        if (action === "toggle") {
          const paused = musicEngine ? musicEngine.togglePause(interaction.guild.id) : (s.paused = !s.paused);
          await interaction.reply({ content: paused ? "⏸️ Dijeda." : "▶️ Dilanjutkan!", flags: MessageFlags.Ephemeral });
        } else if (action === "skip") {
          const next = musicEngine ? await musicEngine.skip(interaction.guild.id) : skipTrackInSession(interaction.guild.id).next;
          await interaction.reply({ content: next ? `⏭️ Skip ke **${next.title}**!` : "⏭️ Antrean selesai.", flags: MessageFlags.Ephemeral });
        } else if (action === "loop") {
          const mode = musicEngine
            ? musicEngine.cycleLoop(interaction.guild.id)
            : (s.loopMode = s.loopMode === "off" ? "track" : s.loopMode === "track" ? "queue" : "off");
          await interaction.reply({ content: `🔁 Loop mode: **${mode.toUpperCase()}**`, flags: MessageFlags.Ephemeral });
        } else if (action === "shuffle") {
          if (musicEngine) await musicEngine.shuffle(interaction.guild.id);
          else {
            for (let i = s.queue.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [s.queue[i], s.queue[j]] = [s.queue[j], s.queue[i]];
            }
          }
          await interaction.reply({ content: "🔀 Antrean diacak!", flags: MessageFlags.Ephemeral });
        } else if (action === "fav" && s.current) {
          ctx.db.p3.addMusicFavorite(interaction.guild.id, interaction.user.id, s.current.title, s.current.url, s.current.author, s.current.durationSec);
          await interaction.reply({ content: `❤️ **${s.current.title}** disimpan ke daftar Favoritmu!`, flags: MessageFlags.Ephemeral });
        }
      },
    },
  ],
  selectMenus: [
    {
      customId: "music:search:pick",
      moduleId: "music",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.isStringSelectMenu()) return;
        const cacheKey = `${interaction.guild.id}:${interaction.user.id}`;
        const entry = searchCache.get(cacheKey);
        const idx = Number(interaction.values[0]);
        const picked = entry && entry.expiresAt > Date.now() ? entry.results[idx] : undefined;
        if (!picked) {
          await interaction.reply(
            buildV2Card({ accentColor: "#EF4444", title: "🔎 Sesi Pencarian Habis", description: "Silakan jalankan `/search` ulang.", ephemeral: true })
          );
          return;
        }
        const vc = (interaction.member as GuildMember | null)?.voice?.channel;
        if (!vc) {
          await interaction.reply(
            buildV2Card({ accentColor: "#EF4444", title: "🔊 Voice Channel Dibutuhkan", description: "Masuk ke Voice Channel dulu ya!", ephemeral: true })
          );
          return;
        }
        await interaction.deferReply();
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const mCfg = cfg.phase3.music;
        const userPrefs = ctx.db.p3.getMusicUserPrefs(interaction.guild.id, interaction.user.id);
        const playOpts = {
          volume: userPrefs.defaultVolume ?? mCfg.defaultVolume,
          radioName: userPrefs.radioName || mCfg.defaultRadioName,
          accentColor: userPrefs.accentColor || cfg.brand.primaryColor,
        };
        if (musicEngine) {
          const res = await musicEngine.play({
            voiceChannel: vc,
            textChannel: interaction.channel && !interaction.channel.isDMBased() ? interaction.channel : null,
            member: (interaction.member as GuildMember | null) ?? undefined,
            query: picked.url,
            ...playOpts,
          });
          if (!res.ok) {
            await interaction.editReply(buildV2Card({ accentColor: "#EF4444", title: "❌ Gagal Memutar", description: res.error || "Error." }) as any);
            return;
          }
        }
        ctx.db.p3.recordTrackPlay(interaction.guild.id, interaction.user.id, interaction.user.username, picked.title, picked.url, picked.durationSec);
        await interaction.editReply(
          buildV2Card({
            accentColor: playOpts.accentColor || "#0EA5E9",
            eyebrow: `📻 ${playOpts.radioName}`,
            title: "🎵 Dipilih dari Pencarian",
            description: `**${picked.title}** — *${picked.author}* (\`${formatSec(picked.durationSec)}\`)`,
            components: [buildPlayerButtons()],
          }) as any
        );
      },
    },
  ],
};
