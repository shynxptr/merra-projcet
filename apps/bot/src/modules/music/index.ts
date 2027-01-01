import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type GuildMember,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";
import { renderProfileCardPng } from "../../core/phase2-canvas.js";
import { renderNowPlayingCardPng } from "../../core/phase3-canvas.js";
import { buildV2Card } from "../../core/v2-ui.js";
import { MerraMusicEngine } from "./engine.js";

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

export function getOrCreateMusicSession(guildId: string, defaults?: { volume?: number; radioName?: string; accentColor?: string }): GuildMusicSession {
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
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, "0")}`;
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

  const full: QueuedTrack = { ...track, id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}` };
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
  description: "Music player & 24/7 radio 100% gratis (tanpa VIP), Server & Personal Prefix, Custom Profile Trigger, & Web Queue.",
  async onInit(ctx) {
    musicEngine = new MerraMusicEngine({
      client: ctx.client,
      getSession: getOrCreateMusicSession,
      logger: ctx.logger,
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
          const hadCurrent = Boolean(getOrCreateMusicSession(message.guild.id, playOpts).current);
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
          const session = getOrCreateMusicSession(message.guild.id, playOpts);
          const track = session.current ?? session.queue[session.queue.length - 1];
          if (track) {
            ctx.db.p3.recordTrackPlay(message.guild.id, message.author.id, message.author.username, track.title, track.url, track.durationSec);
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

        if (cmd === "s" || cmd === "skip") {
          const next = musicEngine ? await musicEngine.skip(message.guild.id) : skipTrackInSession(message.guild.id).next;
          await message.reply(next ? `⏭️ Skip! Sekarang memutar: **${next.title}**` : "⏭️ Antrean selesai.");
          return;
        }

        if (cmd === "q" || cmd === "queue") {
          const s = getOrCreateMusicSession(message.guild.id);
          const lines = [
            s.current ? `▶️ **Sekarang:** ${s.current.title} (${s.current.requesterName})` : "Tidak ada lagu yang diputar.",
            ...s.queue.slice(0, 10).map((t, i) => `${i + 1}. ${t.title} — *${t.requesterName}*`),
          ];
          await message.reply(lines.join("\n"));
          return;
        }

        if (cmd === "247") {
          const s = getOrCreateMusicSession(message.guild.id);
          s.is247 = !s.is247;
          await message.reply(s.is247 ? "♾️ Mode **24/7 Radio** aktif (100% gratis)!" : "⏹️ Mode 24/7 dimatikan.");
          return;
        }

        if (cmd === "stop") {
          if (musicEngine) await musicEngine.stop(message.guild.id);
          else {
            const s = getOrCreateMusicSession(message.guild.id);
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
        .setDescription("🎵 Putar lagu atau tambahkan ke antrean (100% Gratis, mendukung Tema & Nama Radio Pribadi)")
        .addStringOption((o) => o.setName("lagu").setDescription("Judul lagu atau link YouTube/Spotify/SoundCloud").setRequired(true)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const member = interaction.member as GuildMember | null;
        const vc = member?.voice?.channel;
        if (!vc) {
          await interaction.reply({
            content: "🔊 Masuk ke **Voice Channel** dulu ya sebelum memutar lagu!",
            flags: MessageFlags.Ephemeral,
          });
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
            await interaction.editReply({ content: `❌ Gagal memutar lagu: ${res.error}` });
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
          await interaction.editReply({ content: `➕ **${track.title}** ditambahkan ke antrean #${session.queue.length}!` });
        }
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
            footer: `🔊 ${s.volume}% · 🔁 ${s.loopMode} · ♾️ 24/7: ${s.is247 ? "ON" : "OFF"} · Filter: ${s.filter}`,
          })
        );
      },
    },
    // /247 — 100% Free 24/7 Radio toggle
    {
      moduleId: "music",
      data: new SlashCommandBuilder().setName("247").setDescription("♾️ Aktifkan/matikan mode 24/7 Radio (100% Gratis untuk semua member)"),
      async execute(interaction) {
        if (!interaction.guild) return;
        const s = getOrCreateMusicSession(interaction.guild.id);
        s.is247 = !s.is247;
        await interaction.reply({
          content: s.is247
            ? "♾️ Mode **24/7 Radio** AKTIF! (100% gratis & otomatis menjaga room TempVoice tetap hidup)"
            : "⏹️ Mode 24/7 Radio dimatikan.",
        });
      },
    },
    // /filter — 100% Free Audio Filters
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("filter")
        .setDescription("🎛️ Pasang audio filter (Bassboost, Nightcore, Vaporwave, Lo-Fi — 100% Gratis)")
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
              { name: "🎧 8D Surround", value: "8d" }
            )
            .setRequired(true)
        ),
      async execute(interaction) {
        if (!interaction.guild) return;
        const preset = interaction.options.getString("preset", true);
        if (musicEngine) musicEngine.setFilter(interaction.guild.id, preset);
        else getOrCreateMusicSession(interaction.guild.id).filter = preset;
        await interaction.reply({ content: `🎛️ Filter audio diatur ke **${preset.toUpperCase()}**!` });
      },
    },
    // /prefix — Both Personal Member Prefix & Server Default Prefix!
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("prefix")
        .setDescription("⌨️ Atur prefix pribadimu sendiri (bebas ganti huruf/simbol!) atau prefix default server")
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
    // /card-style — 100% Free Unified Profile Card & Music Player Customization (from Murphy Music Card)
    {
      moduleId: "music",
      data: new SlashCommandBuilder()
        .setName("card-style")
        .setDescription("🎨 Atur Banner, Warna Aksen, Nama Radio, Volume & Custom Trigger Kartu Profil (Gratis)")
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
        await interaction.reply({
          content:
            `🎨 **Gaya Kartu Profil & Radio Pribadimu tersimpan (100% Gratis)!**\n` +
            `• Warna Aksen: \`${updated.accentColor || "Default"}\`\n` +
            `• Nama Radio: **${updated.radioName || "Default"}**\n` +
            `• Volume Awal: **${updated.defaultVolume ?? 80}%**\n` +
            `• Custom Trigger Chat: \`${updated.profileTrigger || "Belum diatur"}\``,
          flags: MessageFlags.Ephemeral,
        });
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
};
