import crypto from "node:crypto";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  SlashCommandBuilder,
  type TextChannel,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";
import { renderPassportBookPng, renderVinylTrackCardPng } from "../../core/phase2-canvas.js";
import { getReadOnlyNotice } from "../../core/phase2-helpers.js";
import { buildV2Card } from "../../core/v2-ui.js";

export const communityModule: MerraModule = {
  id: "community",
  name: "Community Walls, Playlist, Passport, Lore, Shoutout, Skills & Wishlist",
  description: "Paspor Event, Wall of Memories, Channel Playlist, Rak Rekomendasi, Kamus Lore, Papan Terima Kasih, Direktori Skill & Emoji Wishlist.",
  commands: [
    // /paspor — Event Passport Book & 1-klik stamp claim
    {
      moduleId: "passport",
      data: new SlashCommandBuilder()
        .setName("paspor")
        .setDescription("🛂 Lihat buku Paspor Event kamu atau klaim stempel event")
        .addStringOption((o) => o.setName("klaim_kode").setDescription("Kode/ID stempel event yang ingin diklaim").setRequired(false)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const stampsDef = cfg.phase2.community.passportStamps;
        const claimCode = interaction.options.getString("klaim_kode")?.trim();

        let claimNotice = "";
        if (claimCode) {
          const found = stampsDef.find(
            (s) => s.id.toLowerCase() === claimCode.toLowerCase() || s.name.toLowerCase() === claimCode.toLowerCase()
          );
          if (!found) {
            claimNotice = `⚠️ Stempel \`${claimCode}\` tidak ditemukan.\n`;
          } else {
            const added = ctx.db.p2.claimPassportStamp(interaction.guild.id, interaction.user.id, found.id);
            claimNotice = added
              ? `🎉 Berhasil mengklaim stempel **${found.emoji} ${found.name}**!\n`
              : `✅ Kamu sudah memiliki stempel **${found.emoji} ${found.name}**.\n`;
          }
        }

        const claimed = new Set(ctx.db.p2.listUserPassportStamps(interaction.guild.id, interaction.user.id).map((c) => c.stampId));
        const nextMs = cfg.phase2.community.passportMilestones.find((m) => m.requiredStamps > claimed.size);
        const png = await renderPassportBookPng({
          username: interaction.user.username,
          serverName: interaction.guild.name,
          stamps: stampsDef.map((s) => ({ emoji: s.emoji, name: s.name, claimed: claimed.has(s.id) })),
          nextRewardText: nextMs ? `Target berikutnya: ${nextMs.requiredStamps} stempel → ${nextMs.rewardLabel}` : "Semua milestone tercapai!",
        });
        await interaction.editReply({
          content: `${claimNotice}🛂 **Paspor Event ${interaction.guild.name}** (${claimed.size}/${stampsDef.length} stempel)`,
          files: [new AttachmentBuilder(png, { name: "passport-book.png" })],
        });
      },
    },
    // /playlist — Share song to #playlist (Canvas Vinyl or Embed) + Random Pick
    {
      moduleId: "song_wall",
      data: new SlashCommandBuilder()
        .setName("playlist")
        .setDescription("🎵 Bagikan lagu ke Playlist Komunitas atau putar rekomendasi acak")
        .addSubcommand((sub) =>
          sub
            .setName("bagikan")
            .setDescription("Tambahkan lagu Spotify/YouTube ke Playlist Komunitas")
            .addStringOption((o) => o.setName("judul").setDescription("Judul lagu").setRequired(true).setMaxLength(120))
            .addStringOption((o) => o.setName("artis").setDescription("Nama artis/penyanyi").setRequired(true).setMaxLength(80))
            .addStringOption((o) => o.setName("link").setDescription("Link Spotify/YouTube").setRequired(true))
            .addStringOption((o) => o.setName("catatan").setDescription("Kenapa kamu suka lagu ini?").setRequired(false).setMaxLength(200))
        )
        .addSubcommand((sub) => sub.setName("acak").setDescription("🎲 Dapatkan 1 rekomendasi lagu acak dari Playlist Komunitas")),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const sub = interaction.options.getSubcommand();

        if (sub === "acak") {
          const tracks = ctx.db.p2.listPlaylistTracks(interaction.guild.id, 100);
          if (tracks.length === 0) {
            await interaction.reply({ content: "Playlist komunitas masih kosong! Jadilah yang pertama lewat `/playlist bagikan` 🎵", flags: MessageFlags.Ephemeral });
            return;
          }
          const pick = tracks[Math.floor(Math.random() * tracks.length)];
          await interaction.reply({
            content: `🎲 **Rekomendasi Acak:** **${pick.title}** — *${pick.artist}* (oleh ${pick.authorName})\n${pick.note ? `> "${pick.note}"\n` : ""}🔗 ${pick.url}`,
          });
          return;
        }

        const ro = getReadOnlyNotice(cfg, "song_wall");
        if (ro) {
          await interaction.reply({ content: ro, flags: MessageFlags.Ephemeral });
          return;
        }

        await interaction.deferReply();
        const title = interaction.options.getString("judul", true).trim();
        const artist = interaction.options.getString("artis", true).trim();
        const url = interaction.options.getString("link", true).trim();
        const note = interaction.options.getString("catatan")?.trim() || "";

        const track = ctx.db.p2.addPlaylistTrack({
          guildId: interaction.guild.id,
          authorId: interaction.user.id,
          authorName: interaction.user.username,
          url,
          title,
          artist,
          note,
        });

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`community:track_like:${track.id}`).setLabel("❤️ Suka (0)").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setLabel("🎧 Dengarkan").setStyle(ButtonStyle.Link).setURL(url.startsWith("http") ? url : "https://open.spotify.com")
        );

        const useCanvas = cfg.phase2.community.playlistRenderMode === "canvas";
        const targetCh = cfg.phase2.community.playlistChannelId
          ? (interaction.guild.channels.cache.get(cfg.phase2.community.playlistChannelId) as TextChannel | undefined)
          : null;

        if (useCanvas) {
          const png = await renderVinylTrackCardPng({
            title,
            artist,
            recommendedBy: interaction.user.username,
            note,
            serverName: interaction.guild.name,
            primaryColor: cfg.brand.primaryColor,
          });
          const payload = { files: [new AttachmentBuilder(png, { name: "vinyl-track.png" })], components: [row] };
          if (targetCh?.isTextBased() && targetCh.id !== interaction.channelId) {
            await targetCh.send(payload);
            await interaction.editReply({ content: `🎵 Lagu **${title}** berhasil dikirim ke <#${targetCh.id}>!` });
          } else {
            await interaction.editReply(payload);
          }
        } else {
          const cardPayload = buildV2Card({
            accentColor: 0x7c83fd,
            eyebrow: "Playlist Komunitas",
            title: `🎵 ${title}`,
            description: `**${artist}**${note ? `\n\n> "${note}"` : ""}`,
            components: [row],
            footer: `Direkomendasikan oleh ${interaction.user.username}`,
          });
          if (targetCh?.isTextBased() && targetCh.id !== interaction.channelId) {
            await targetCh.send(cardPayload);
            await interaction.editReply({ content: `🎵 Lagu **${title}** berhasil dikirim ke <#${targetCh.id}>!` });
          } else {
            await interaction.editReply(cardPayload);
          }
        }
      },
    },
    // /kamus — Kamus & Lore Server (autocomplete + usul)
    {
      moduleId: "server_lore",
      data: new SlashCommandBuilder()
        .setName("kamus")
        .setDescription("📖 Cari istilah inside-joke / lore server atau usulkan istilah baru")
        .addSubcommand((sub) =>
          sub
            .setName("cari")
            .setDescription("Cari arti istilah khas server")
            .addStringOption((o) => o.setName("istilah").setDescription("Ketik istilah").setRequired(true).setAutocomplete(true))
        )
        .addSubcommand((sub) =>
          sub
            .setName("usul")
            .setDescription("Usulkan istilah lore baru untuk masuk Kamus Server")
            .addStringOption((o) => o.setName("istilah").setDescription("Nama istilah").setRequired(true).setMaxLength(80))
            .addStringOption((o) => o.setName("arti").setDescription("Penjelasan singkat").setRequired(true).setMaxLength(400))
        ),
      async autocomplete(interaction, ctx) {
        if (!interaction.guild) return;
        const q = interaction.options.getFocused();
        const terms = ctx.db.p2.listLoreTerms(interaction.guild.id, "approved", q).slice(0, 20);
        await interaction.respond(terms.map((t) => ({ name: t.term.slice(0, 100), value: t.id })));
      },
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const sub = interaction.options.getSubcommand();
        if (sub === "usul") {
          const term = interaction.options.getString("istilah", true).trim();
          const def = interaction.options.getString("arti", true).trim();
          ctx.db.p2.createLoreTerm({
            guildId: interaction.guild.id,
            term,
            definition: def,
            authorId: interaction.user.id,
            authorName: interaction.user.username,
            status: "pending",
          });
          await interaction.reply({
            content: `📖 Usulan istilah **${term}** masuk antrean review di Admin Inbox!`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        const q = interaction.options.getString("istilah", true).trim();
        const terms = ctx.db.p2.listLoreTerms(interaction.guild.id, "approved");
        const found = terms.find((t) => t.id === q || t.term.toLowerCase() === q.toLowerCase()) ?? terms.find((t) => t.term.toLowerCase().includes(q.toLowerCase()));
        if (!found) {
          await interaction.reply({ content: `Istilah \`${q}\` belum ada di Kamus Server. Usulkan lewat \`/kamus usul\`!`, flags: MessageFlags.Ephemeral });
          return;
        }
        ctx.db.p2.bumpLoreView(found.id);
        await interaction.reply(
          buildV2Card({
            accentColor: 0x34d399,
            eyebrow: "Kamus Lore & Inside-Joke Server",
            title: `📖 ${found.term}`,
            description: found.definition,
            footer: `Kontributor: ${found.authorName} · Dicari ${found.views + 1}x`,
          })
        );
      },
    },
    // /terimakasih — Papan Terima Kasih (Shoutout)
    {
      moduleId: "memories",
      data: new SlashCommandBuilder()
        .setName("terimakasih")
        .setDescription("💛 Kirim catatan apresiasi / terima kasih ke teman di Papan Terima Kasih")
        .addUserOption((o) => o.setName("untuk").setDescription("Siapa yang ingin kamu apresiasi?").setRequired(true))
        .addStringOption((o) => o.setName("pesan").setDescription("Pesan terima kasihmu").setRequired(true).setMaxLength(280)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const target = interaction.options.getUser("untuk", true);
        const msg = interaction.options.getString("pesan", true).trim();
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        ctx.db.p2.createShoutout({
          guildId: interaction.guild.id,
          fromUserId: interaction.user.id,
          fromUserName: interaction.user.username,
          toUserId: target.id,
          toUserName: target.username,
          message: msg,
          status: cfg.phase2.community.shoutoutRequireApproval ? "pending" : "approved",
        });
        await interaction.reply({
          content: `💛 **Terima kasih terkirim untuk <@${target.id}>!**\n> "${msg}"`,
        });
      },
    },
    // /bantu — Direktori "Bisa Bantu Apa?"
    {
      moduleId: "memories",
      data: new SlashCommandBuilder()
        .setName("bantu")
        .setDescription("🤝 Daftarkan keahlianmu atau cari teman yang bisa membantu di server")
        .addSubcommand((sub) =>
          sub
            .setName("daftar")
            .setDescription("Tambahkan keahlianmu ke Direktori Server")
            .addStringOption((o) => o.setName("keahlian").setDescription("Pisahkan dengan koma, misal: Desain, Coding").setRequired(true))
            .addStringOption((o) => o.setName("catatan").setDescription("Deskripsi singkat").setRequired(false).setMaxLength(180))
        )
        .addSubcommand((sub) =>
          sub
            .setName("cari")
            .setDescription("Cari member berdasarkan keahlian")
            .addStringOption((o) => o.setName("tag").setDescription("Tag keahlian (opsional)").setRequired(false))
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const sub = interaction.options.getSubcommand();
        if (sub === "daftar") {
          const tags = interaction.options
            .getString("keahlian", true)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          const note = interaction.options.getString("catatan")?.trim() || "";
          ctx.db.p2.upsertSkillEntry(interaction.guild.id, interaction.user.id, interaction.user.username, tags, note);
          await interaction.reply({ content: `🤝 Keahlianmu (**${tags.join(", ")}**) sudah tercatat di Direktori Server!`, flags: MessageFlags.Ephemeral });
          return;
        }
        const tag = interaction.options.getString("tag")?.trim();
        const entries = ctx.db.p2.listSkillEntries(interaction.guild.id, tag);
        if (entries.length === 0) {
          await interaction.reply({ content: "Belum ada member yang terdaftar untuk tag tersebut.", flags: MessageFlags.Ephemeral });
          return;
        }
        const lines = entries.slice(0, 10).map((e) => `• <@${e.userId}> — **${e.tags.join(", ")}**${e.note ? ` · _${e.note}_` : ""}`);
        await interaction.reply({ content: `🤝 **Direktori Bisa Bantu Apa?**\n${lines.join("\n")}`, flags: MessageFlags.Ephemeral });
      },
    },
    // /kenangan — Wall of Memories
    {
      moduleId: "memories",
      data: new SlashCommandBuilder()
        .setName("kenangan")
        .setDescription("📸 Kirim foto momen seru ke Wall of Memories atau buka kenangan acak")
        .addSubcommand((sub) =>
          sub
            .setName("kirim")
            .setDescription("Kirim momen ke Wall of Memories")
            .addAttachmentOption((o) => o.setName("foto").setDescription("Foto momen seru").setRequired(true))
            .addStringOption((o) => o.setName("caption").setDescription("Cerita singkat momen ini").setRequired(true).setMaxLength(260))
            .addStringOption((o) => o.setName("tag").setDescription("Tag event (misal: Nobar, Mabar, Anniversary)").setRequired(false))
        )
        .addSubcommand((sub) => sub.setName("kejutan").setDescription("🎲 Tampilkan 1 kenangan acak dari Wall of Memories")),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const sub = interaction.options.getSubcommand();
        if (sub === "kejutan") {
          const list = ctx.db.p2.listMemories(interaction.guild.id, { status: "approved", limit: 100 });
          if (list.length === 0) {
            await interaction.reply({ content: "Wall of Memories masih kosong. Kirim kenangan pertamamu lewat `/kenangan kirim`!", flags: MessageFlags.Ephemeral });
            return;
          }
          const pick = list[Math.floor(Math.random() * list.length)];
          await interaction.reply(
            buildV2Card({
              accentColor: 0xf472b6,
              eyebrow: "Wall of Memories · Kenangan Acak",
              title: `📸 ${pick.eventTag}`,
              description: pick.caption,
              imageUrl: pick.imageUrl || undefined,
              footer: `Dikirim oleh ${pick.authorName} · ${pick.createdAt.slice(0, 10)}`,
            })
          );
          return;
        }

        const att = interaction.options.getAttachment("foto", true);
        const caption = interaction.options.getString("caption", true).trim();
        const tag = interaction.options.getString("tag")?.trim() || "Umum";
        const hash = crypto.createHash("sha256").update(`${att.name}:${att.size}`).digest("hex");
        const res = ctx.db.p2.createMemory({
          guildId: interaction.guild.id,
          authorId: interaction.user.id,
          authorName: interaction.user.username,
          imageUrl: att.url,
          imageHash: hash,
          caption,
          eventTag: tag,
          status: "pending",
        });
        if (res.duplicate) {
          await interaction.reply({ content: "⚠️ Foto kenangan ini sudah pernah dikirim sebelumnya!", flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.reply({
          content: "📸 Kenanganmu berhasil dikirim dan menunggu persetujuan di Admin Inbox!",
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],
  buttons: [
    {
      customId: "community:track_like:",
      matchPrefix: true,
      moduleId: "song_wall",
      async execute(interaction, ctx) {
        const trackId = interaction.customId.split(":")[2];
        const res = ctx.db.p2.toggleTrackLike(trackId, interaction.user.id);
        if (!res) {
          await interaction.reply({ content: "Lagu tidak ditemukan.", flags: MessageFlags.Ephemeral });
          return;
        }
        const comps = interaction.message.components;
        await interaction.reply({
          content: res.liked ? `❤️ Kamu menyukai lagu ini! Total suka: **${res.count}**.` : `💔 Suka dibatalkan. Total suka: **${res.count}**.`,
          flags: MessageFlags.Ephemeral,
        });
        void comps;
      },
    },
  ],
};
