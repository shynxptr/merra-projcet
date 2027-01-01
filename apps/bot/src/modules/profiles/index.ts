import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  type GuildMember,
  type TextChannel,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";
import {
  renderDuoCardPng,
  renderGreetingCardPng,
  renderMemberIdCardPng,
  renderProfileCardPng,
  renderQuoteCardPng,
  renderTimeCapsuleCardPng,
  renderTwibbonPng,
} from "../../core/phase2-canvas.js";
import { getPublicSlugUrl, getReadOnlyNotice, parseDurationMs, safeSendMemberDM } from "../../core/phase2-helpers.js";

let capsuleInterval: NodeJS.Timeout | null = null;
const birthdaySentToday = new Set<string>();

function getWibTodayParts(): { ymd: string; md: string } {
  const wib = new Date(Date.now() + 7 * 3600_000);
  const ymd = wib.toISOString().slice(0, 10);
  return { ymd, md: ymd.slice(5, 10) };
}

export const profilesModule: MerraModule = {
  id: "profiles",
  name: "Member Profiles, Intro, Twibbon, Nickname, Quotes, Greetings & Time Capsules",
  description: "Kartu profil, intro, member ID, twibbon HD, nickname, quote maker, kartu ucapan, duo & kapsul waktu.",
  onInit(ctx) {
    if (capsuleInterval) clearInterval(capsuleInterval);
    capsuleInterval = setInterval(async () => {
      try {
        // 1. Time Capsule Auto-Delivery
        const due = ctx.db.p2.listDueCapsules(new Date().toISOString());
        for (const cap of due) {
          const guild = ctx.client.guilds.cache.get(cap.guildId);
          if (!guild) continue;
          const user = await ctx.client.users.fetch(cap.userId).catch(() => null);
          if (user) {
            const png = await renderTimeCapsuleCardPng({
              username: cap.username,
              message: cap.message,
              createdAt: cap.createdAt,
              deliveredAt: new Date().toISOString(),
              serverName: guild.name,
            });
            await safeSendMemberDM({
              ctx,
              guildId: cap.guildId,
              userId: cap.userId,
              prefKey: "dmCapsule",
              title: "⏳ Kapsul Waktumu Sudah Terbuka!",
              content: `⏳ Kapsul Waktu dari ${cap.createdAt.slice(0, 10)}: ${cap.message}`,
              payload: {
                content: `⏳ **Kapsul Waktu dari ${cap.createdAt.slice(0, 10)}** akhirnya terbuka!`,
                files: [new AttachmentBuilder(png, { name: "time-capsule.png" })],
              },
            });
          }
          ctx.db.p2.markCapsuleDelivered(cap.id);
        }

        // 2. Automated Daily Birthday Wishes (WIB) + Admin Inbox Auto-Draft
        const { ymd, md } = getWibTodayParts();
        for (const guild of ctx.client.guilds.cache.values()) {
          const cfg = ctx.db.getGuildConfig(guild.id, guild.name);
          const birthdays = ctx.db.p2.listUpcomingBirthdays(guild.id).filter((p) => p.birthdayMd === md);
          for (const prof of birthdays) {
            const dedupKey = `${guild.id}:${prof.userId}:${ymd}`;
            if (birthdaySentToday.has(dedupKey)) continue;
            birthdaySentToday.add(dedupKey);

            const prefs = ctx.db.p2.getMemberPrefs(guild.id, prof.userId);
            if (prefs.birthdayPrivacy === "off") continue;

            const png = await renderGreetingCardPng({
              title: "Selamat Ulang Tahun!",
              senderName: cfg.brand.serverName || guild.name,
              recipientName: prof.displayName || prof.username,
              message: `Selamat ulang tahun ${prof.displayName || prof.username}! Semoga sehat selalu, penuh kebahagiaan, dan makin bersinar bersama keluarga ${cfg.brand.serverName || guild.name}!`,
              sticker: "🎂",
              serverName: cfg.brand.serverName || guild.name,
              accentColor: cfg.brand.primaryColor,
            }).catch(() => null);

            await safeSendMemberDM({
              ctx,
              guildId: guild.id,
              userId: prof.userId,
              prefKey: "dmBirthday",
              title: `🎂 Selamat Ulang Tahun dari ${cfg.brand.serverName || guild.name}!`,
              content: `🎂 Selamat ulang tahun **${prof.displayName || prof.username}**! Semoga harimu penuh kebahagiaan!`,
              payload: png
                ? {
                    content: `🎂 **Selamat Ulang Tahun, <@${prof.userId}>!**`,
                    files: [new AttachmentBuilder(png, { name: "birthday-card.png" })],
                  }
                : undefined,
            });

            if (prefs.birthdayPrivacy === "public" && cfg.phase2.profiles.birthdayChannelId) {
              const ch = guild.channels.cache.get(cfg.phase2.profiles.birthdayChannelId) as TextChannel | undefined;
              if (ch?.isTextBased()) {
                await ch
                  .send({
                    content: `🎉 **Hari ini <@${prof.userId}> berulang tahun!** Yuk ucapkan selamat di sini! 🎂`,
                    files: png ? [new AttachmentBuilder(png, { name: "birthday-card.png" })] : [],
                  })
                  .catch(() => null);
              }
            }

            // Auto-create Admin Inbox Draft so admin can also customize/pin a special announcement
            ctx.db.p2.createInboxDraft({
              guildId: guild.id,
              kind: "birthday",
              title: `🎂 Ulang Tahun Hari Ini: ${prof.displayName || prof.username}`,
              summary: `Member ${prof.username} berulang tahun hari ini (${ymd}). Ucapan otomatis sudah dikirim sesuai privasi (${prefs.birthdayPrivacy}).`,
              payload: { userId: prof.userId, username: prof.username, date: ymd },
            });
          }
        }
      } catch (err) {
        ctx.logger.error("Profiles scheduler error:", err);
      }
    }, 60_000);
  },
  onShutdown() {
    if (capsuleInterval) clearInterval(capsuleInterval);
  },
  commands: [
    // /intro — Kartu Kenalan Member (custom fields from Admin)
    {
      moduleId: "profiles",
      data: new SlashCommandBuilder().setName("intro").setDescription("👋 Isi & kirim Kartu Kenalan cantik ke channel intro / Portal"),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const ro = getReadOnlyNotice(cfg, "profiles");
        if (ro) {
          await interaction.reply({ content: ro, flags: MessageFlags.Ephemeral });
          return;
        }
        const fields = cfg.phase2.profiles.introFields.slice(0, 5);
        const modal = new ModalBuilder().setCustomId("profiles:intro_modal").setTitle("👋 Kartu Kenalan Member");
        for (const f of fields) {
          modal.addComponents(
            new ActionRowBuilder<TextInputBuilder>().addComponents(
              new TextInputBuilder()
                .setCustomId(`field_${f.id}`)
                .setLabel(f.label.slice(0, 45))
                .setPlaceholder(f.placeholder.slice(0, 100))
                .setRequired(f.required)
                .setStyle(TextInputStyle.Short)
            )
          );
        }
        await interaction.showModal(modal);
      },
    },
    // /profile — Kartu Profil + Member ID + Social Links
    {
      moduleId: "profiles",
      data: new SlashCommandBuilder()
        .setName("profile")
        .setDescription("🪪 Lihat Kartu Profil & Member ID milikmu atau member lain")
        .addUserOption((o) => o.setName("member").setDescription("Pilih member (opsional)").setRequired(false)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.deferReply();
        const target = interaction.options.getUser("member") ?? interaction.user;
        const member = (await interaction.guild.members.fetch(target.id).catch(() => null)) as GuildMember | null;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const prof =
          ctx.db.p2.getProfile(interaction.guild.id, target.id) ??
          ctx.db.p2.upsertProfile({
            guildId: interaction.guild.id,
            userId: target.id,
            username: target.username,
            displayName: member?.displayName || target.username,
            avatarUrl: target.displayAvatarURL({ extension: "png", size: 256 }),
            joinedAt: member?.joinedAt?.toISOString(),
          });

        const theme = cfg.phase2.profiles.cardThemes.find((t) => t.id === prof.cardThemeId);
        const badgeNames = prof.selectedBadges
          .map((bid) => cfg.phase2.profiles.badges.find((b) => b.id === bid))
          .filter(Boolean)
          .map((b) => `${b!.emoji} ${b!.name}`);

        const lvl = ctx.db.p3.getLevelUser(interaction.guild.id, target.id);
        const mp = ctx.db.p3.getMusicUserPrefs(interaction.guild.id, target.id);
        const png = await renderProfileCardPng({
          config: cfg,
          displayName: prof.displayName,
          username: prof.username,
          avatarUrl: target.displayAvatarURL({ extension: "png", size: 256 }),
          memberNumber: prof.memberNumber,
          bio: prof.bio,
          introAnswers: prof.introAnswers,
          badges: badgeNames,
          headerAccent: mp.accentColor || prof.headerAccent,
          bannerUrl: mp.bannerUrl,
          radioName: mp.radioName,
          levelSummary: {
            overallLevel: lvl.overallLevel,
            chatLevel: lvl.chatLevel,
            voiceLevel: lvl.voiceLevel,
            dailyStreak: lvl.dailyStreak,
          },
          musicStats: { songsPlayed: mp.songsPlayed, listenMinutes: Math.round(mp.listenSeconds / 60) },
          signature: prof.customSignature,
          themeBgStart: theme?.background,
          themeBgEnd: theme?.secondary,
        });

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`profiles:idcard:${target.id}`)
            .setLabel("🪪 Member ID Card")
            .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
            .setLabel("🌐 Buka Profil Web")
            .setStyle(ButtonStyle.Link)
            .setURL(`${ctx.env.publicUrl.replace(/\/$/, "")}/m/${target.id}?g=${interaction.guild.id}`)
        );

        await interaction.editReply({
          files: [new AttachmentBuilder(png, { name: "profile-card.png" })],
          components: [row],
        });
      },
    },
    // /preview — Ephemeral Live Preview of own card
    {
      moduleId: "profiles",
      data: new SlashCommandBuilder().setName("preview").setDescription("👀 Pratinjau Kartu Profil kamu secara privat (hanya kamu yang lihat)"),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const prof = ctx.db.p2.getProfile(interaction.guild.id, interaction.user.id);
        const png = await renderProfileCardPng({
          config: cfg,
          displayName: prof?.displayName || interaction.user.username,
          username: interaction.user.username,
          avatarUrl: interaction.user.displayAvatarURL({ extension: "png", size: 256 }),
          memberNumber: prof?.memberNumber ?? 1,
          bio: prof?.bio ?? "",
          introAnswers: prof?.introAnswers ?? {},
          badges: prof?.selectedBadges ?? [],
          headerAccent: prof?.headerAccent,
          signature: prof?.customSignature,
        });
        await interaction.editReply({
          content: "👀 Ini pratinjau privat Kartu Profilmu!",
          files: [new AttachmentBuilder(png, { name: "preview-card.png" })],
        });
      },
    },
    // /twibbon — Download HD Avatar Frame
    {
      moduleId: "profiles",
      data: new SlashCommandBuilder()
        .setName("twibbon")
        .setDescription("🖼️ Pasang bingkai Twibbon server pada avatarmu dan unduh kualitas HD")
        .addStringOption((o) => o.setName("bingkai").setDescription("Nama bingkai (opsional)").setRequired(false)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const query = interaction.options.getString("bingkai")?.toLowerCase() ?? "";
        const frame =
          cfg.phase2.profiles.twibbons.find((t) => t.name.toLowerCase().includes(query) || t.id === query) ??
          cfg.phase2.profiles.twibbons[0];
        const png = await renderTwibbonPng({
          avatarUrl: interaction.user.displayAvatarURL({ extension: "png", size: 512 }),
          displayName: interaction.user.username,
          frameName: frame?.name || `${interaction.guild.name} Official`,
          primaryColor: cfg.brand.primaryColor,
          secondaryColor: cfg.brand.secondaryColor,
        });
        ctx.db.p2.bumpMetric(interaction.guild.id, "cards_generated");
        await interaction.editReply({
          content: `🖼️ **Twibbon HD siap diunduh!** Klik kanan / simpan gambar di bawah untuk dipakai jadi foto profil.`,
          files: [new AttachmentBuilder(png, { name: "twibbon-hd.png" })],
        });
      },
    },
    // /nick — Aesthetic Nickname Decorator + Quick-Reset + History
    {
      moduleId: "profiles",
      data: new SlashCommandBuilder()
        .setName("nick")
        .setDescription("✨ Percantik nickname servermu atau reset cepat ke nama asli")
        .addStringOption((o) =>
          o
            .setName("aksi")
            .setDescription("Pilih aksi")
            .addChoices(
              { name: "✨ Terapkan Preset Estetik", value: "apply" },
              { name: "🔄 Reset ke Nama Asli", value: "reset" },
              { name: "🕘 Lihat 3 Riwayat Terakhir", value: "history" }
            )
            .setRequired(true)
        )
        .addStringOption((o) => o.setName("preset").setDescription("Nama preset (untuk Terapkan)").setRequired(false)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const member = (await interaction.guild.members.fetch(interaction.user.id).catch(() => null)) as GuildMember | null;
        if (!member) return;
        const aksi = interaction.options.getString("aksi", true);
        const hist = ctx.db.p2.getNickHistory(interaction.guild.id, interaction.user.id);

        if (aksi === "history") {
          await interaction.reply({
            content:
              hist.history.length > 0
                ? `🕘 **3 Nickname Terakhir:**\n${hist.history.map((h, i) => `${i + 1}. \`${h}\``).join("\n")}\n\nNama asli tersimpan: \`${hist.originalNick || interaction.user.username}\``
                : "Belum ada riwayat perubahan nickname.",
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (aksi === "reset") {
          const orig = hist.originalNick || null;
          await member.setNickname(orig, "Merra Quick-Reset Nickname").catch(() => null);
          await interaction.reply({
            content: `🔄 Nickname dikembalikan ke **${orig || interaction.user.username}**!`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        const q = interaction.options.getString("preset")?.toLowerCase() ?? "";
        const preset =
          cfg.phase2.profiles.nickPresets.find((p) => p.name.toLowerCase().includes(q) || p.id === q) ??
          cfg.phase2.profiles.nickPresets[0];
        if (!preset) {
          await interaction.reply({ content: "Belum ada preset nickname yang diatur admin.", flags: MessageFlags.Ephemeral });
          return;
        }
        const baseName = hist.originalNick || member.displayName;
        const decorated = `${preset.prefix}${baseName}${preset.suffix}`.slice(0, 32);
        const ok = await member
          .setNickname(decorated, "Merra Nickname Studio")
          .then(() => true)
          .catch(() => false);
        if (!ok) {
          await interaction.reply({
            content: "Bot belum bisa mengubah nicknamemu (kemungkinan role kamu lebih tinggi dari role bot).",
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        ctx.db.p2.pushNickHistory(interaction.guild.id, interaction.user.id, baseName, decorated);
        await interaction.reply({
          content: `✨ Nickname berhasil diubah jadi **${decorated}**! (Gunakan \`/nick reset\` kapan saja untuk kembali ke nama asli)`,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    // /quote — Quote Card Maker + Gallery
    {
      moduleId: "profiles",
      data: new SlashCommandBuilder()
        .setName("quote")
        .setDescription("💬 Abadikan kutipan lucu/bijak jadi gambar estetik & simpan ke Galeri")
        .addUserOption((o) => o.setName("penulis").setDescription("Siapa yang mengucapkan?").setRequired(true))
        .addStringOption((o) => o.setName("kutipan").setDescription("Isi kutipan").setRequired(true).setMaxLength(280)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.deferReply();
        const author = interaction.options.getUser("penulis", true);
        const content = interaction.options.getString("kutipan", true).trim();
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        ctx.db.p2.createQuote({
          guildId: interaction.guild.id,
          authorId: author.id,
          authorName: author.username,
          authorAvatar: author.displayAvatarURL({ extension: "png", size: 128 }),
          content,
          quotedById: interaction.user.id,
          quotedByName: interaction.user.username,
        });
        const png = await renderQuoteCardPng({
          authorName: author.username,
          avatarUrl: author.displayAvatarURL({ extension: "png", size: 256 }),
          quote: content,
          serverName: interaction.guild.name,
          primaryColor: cfg.brand.primaryColor,
        });
        ctx.db.p2.bumpMetric(interaction.guild.id, "cards_generated");
        await interaction.editReply({
          files: [new AttachmentBuilder(png, { name: "quote-card.png" })],
        });
      },
    },
    // /ucapan — Greeting Card Studio (Direct DM and/or Birthday channel)
    {
      moduleId: "profiles",
      data: new SlashCommandBuilder()
        .setName("ucapan")
        .setDescription("💌 Buat & kirim Kartu Ucapan berstiker ke DM penerima dan/atau channel ultah")
        .addUserOption((o) => o.setName("penerima").setDescription("Siapa penerimanya?").setRequired(true))
        .addStringOption((o) => o.setName("pesan").setDescription("Isi ucapan hangatmu").setRequired(true).setMaxLength(300))
        .addStringOption((o) =>
          o
            .setName("tujuan")
            .setDescription("Kirim ke mana?")
            .addChoices(
              { name: "📩 Direct DM Penerima", value: "dm" },
              { name: "🎂 Channel Ultah / Ucapan", value: "channel" },
              { name: "✨ Keduanya (DM + Channel)", value: "both" }
            )
            .setRequired(true)
        )
        .addStringOption((o) => o.setName("judul").setDescription("Judul kartu (misal: Selamat Ulang Tahun!)").setRequired(false))
        .addStringOption((o) => o.setName("stiker").setDescription("Emoji stiker hiasan (misal: 🎂, 🎉, 🌸)").setRequired(false)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const recipient = interaction.options.getUser("penerima", true);
        const pesan = interaction.options.getString("pesan", true).trim();
        const tujuan = interaction.options.getString("tujuan", true);
        const judul = interaction.options.getString("judul") || "Kartu Ucapan Spesial";
        const stiker = interaction.options.getString("stiker") || "🎂";
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);

        const png = await renderGreetingCardPng({
          title: judul,
          recipientName: recipient.username,
          senderName: interaction.user.username,
          message: pesan,
          sticker: stiker,
          accentColor: cfg.brand.primaryColor,
          serverName: interaction.guild.name,
        });
        ctx.db.p2.bumpMetric(interaction.guild.id, "cards_generated");

        // Also save to recipient's Wish Wall
        ctx.db.p2.addGuestbookEntry({
          guildId: interaction.guild.id,
          targetUserId: recipient.id,
          authorId: interaction.user.id,
          authorName: interaction.user.username,
          authorAvatar: interaction.user.displayAvatarURL({ extension: "png", size: 64 }),
          message: `${stiker} ${pesan}`,
          kind: "wish",
        });

        const results: string[] = [];
        if (tujuan === "dm" || tujuan === "both") {
          const dmRes = await safeSendMemberDM({
            ctx,
            guildId: interaction.guild.id,
            userId: recipient.id,
            prefKey: "dmBirthday",
            title: `💌 Kartu Ucapan dari ${interaction.user.username}`,
            content: `💌 ${pesan}`,
            payload: {
              content: `💌 Kamu menerima kartu ucapan spesial dari **${interaction.user.username}** di **${interaction.guild.name}**!`,
              files: [new AttachmentBuilder(png, { name: "greeting-card.png" })],
            },
          });
          results.push(dmRes === "dm" ? "✅ Terkirim ke DM penerima" : "📬 DM penerima tertutup/opt-out → tersimpan di Fallback Inbox Portal");
        }
        if (tujuan === "channel" || tujuan === "both") {
          const targetChId = cfg.phase2.profiles.birthdayChannelId || interaction.channelId;
          const ch = interaction.guild.channels.cache.get(targetChId) as TextChannel | undefined;
          if (ch?.isTextBased()) {
            await ch.send({
              content: `${stiker} Ucapan spesial untuk <@${recipient.id}> dari <@${interaction.user.id}>!`,
              files: [new AttachmentBuilder(png, { name: "greeting-card.png" })],
            });
            results.push(`✅ Diposting ke <#${ch.id}>`);
          }
        }
        await interaction.editReply({ content: `🎉 **Kartu Ucapan terkirim!**\n${results.join("\n")}` });
      },
    },
    // /capsule — Time Capsule
    {
      moduleId: "profiles",
      data: new SlashCommandBuilder()
        .setName("capsule")
        .setDescription("⏳ Tulis Kapsul Waktu untuk dirimu sendiri di masa depan")
        .addStringOption((o) => o.setName("durasi").setDescription("Kapan dibuka? Misal: 30d, 90d, 365d, atau 1h").setRequired(true))
        .addStringOption((o) => o.setName("pesan").setDescription("Pesan untuk dirimu di masa depan").setRequired(true).setMaxLength(800)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const durMs = parseDurationMs(interaction.options.getString("durasi", true));
        if (!durMs || durMs < 60_000) {
          await interaction.reply({ content: "Format durasi tidak valid. Contoh: `1h`, `7d`, `30d`, `180d`, `365d`.", flags: MessageFlags.Ephemeral });
          return;
        }
        const deliverAt = new Date(Date.now() + durMs).toISOString();
        const pesan = interaction.options.getString("pesan", true).trim();
        ctx.db.p2.createTimeCapsule(interaction.guild.id, interaction.user.id, interaction.user.username, pesan, deliverAt);
        await interaction.reply({
          content: `⏳ **Kapsul Waktu terkunci!** Pesanmu akan dikirim kembali lewat DM pada <t:${Math.floor(new Date(deliverAt).getTime() / 1000)}:F>.`,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    // /duo — Bestie / Duo Partner Card
    {
      moduleId: "profiles",
      data: new SlashCommandBuilder()
        .setName("duo")
        .setDescription("💞 Undang teman jadi Bestie/Duo resmi, lihat Kartu Duo, atau lepas diam-diam")
        .addSubcommand((sub) =>
          sub
            .setName("undang")
            .setDescription("Undang teman menjadi Bestie/Duo")
            .addUserOption((o) => o.setName("teman").setDescription("Pilih teman").setRequired(true))
            .addStringOption((o) => o.setName("caption").setDescription("Caption duo kalian").setRequired(false).setMaxLength(80))
        )
        .addSubcommand((sub) => sub.setName("kartu").setDescription("Lihat Kartu Bestie/Duo kamu"))
        .addSubcommand((sub) => sub.setName("lepas").setDescription("Lepas status Duo secara diam-diam tanpa notifikasi publik")),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const sub = interaction.options.getSubcommand();
        if (sub === "lepas") {
          const ok = ctx.db.p2.unlinkDuo(interaction.guild.id, interaction.user.id);
          await interaction.reply({
            content: ok ? "✅ Status Bestie/Duo telah dilepas secara diam-diam." : "Kamu belum memiliki Bestie/Duo aktif.",
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        if (sub === "kartu") {
          const duo = ctx.db.p2.getUserDuo(interaction.guild.id, interaction.user.id);
          if (!duo || duo.status !== "active") {
            await interaction.reply({ content: "Kamu belum punya Bestie/Duo aktif. Undang temanmu lewat `/duo undang`!", flags: MessageFlags.Ephemeral });
            return;
          }
          await interaction.deferReply();
          const uA = await ctx.client.users.fetch(duo.userA).catch(() => null);
          const uB = await ctx.client.users.fetch(duo.userB).catch(() => null);
          const png = await renderDuoCardPng({
            serverName: interaction.guild.name,
            userAName: duo.userAName,
            userBName: duo.userBName,
            avatarA: uA?.displayAvatarURL({ extension: "png", size: 256 }),
            avatarB: uB?.displayAvatarURL({ extension: "png", size: 256 }),
            caption: duo.caption,
            sinceDate: duo.createdAt,
          });
          await interaction.editReply({ files: [new AttachmentBuilder(png, { name: "duo-card.png" })] });
          return;
        }
        // undang
        const friend = interaction.options.getUser("teman", true);
        if (friend.id === interaction.user.id || friend.bot) {
          await interaction.reply({ content: "Pilih teman member lain ya!", flags: MessageFlags.Ephemeral });
          return;
        }
        const caption = interaction.options.getString("caption") || "Bestie Duo";
        const invite = ctx.db.p2.createDuoInvite(
          interaction.guild.id,
          interaction.user.id,
          interaction.user.username,
          friend.id,
          friend.username,
          caption
        );
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`profiles:duo_accept:${invite.id}`).setLabel("💞 Terima Jadi Bestie/Duo").setStyle(ButtonStyle.Success)
        );
        await interaction.reply({
          content: `💞 <@${friend.id}>, **${interaction.user.username}** mengajakmu jadi **Bestie/Duo** (*"${caption}"*)!`,
          components: [row],
        });
      },
    },
  ],
  modals: [
    {
      customId: "profiles:intro_modal",
      moduleId: "profiles",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const answers: Record<string, string> = {};
        for (const f of cfg.phase2.profiles.introFields.slice(0, 5)) {
          const val = interaction.fields.getTextInputValue(`field_${f.id}`).trim();
          if (val) answers[f.label] = val;
        }
        const member = (await interaction.guild.members.fetch(interaction.user.id).catch(() => null)) as GuildMember | null;
        const prof = ctx.db.p2.upsertProfile({
          guildId: interaction.guild.id,
          userId: interaction.user.id,
          username: interaction.user.username,
          displayName: member?.displayName || interaction.user.username,
          avatarUrl: interaction.user.displayAvatarURL({ extension: "png", size: 256 }),
          introAnswers: answers,
          joinedAt: member?.joinedAt?.toISOString(),
        });

        const png = await renderProfileCardPng({
          config: cfg,
          displayName: prof.displayName,
          username: prof.username,
          avatarUrl: interaction.user.displayAvatarURL({ extension: "png", size: 256 }),
          memberNumber: prof.memberNumber,
          bio: prof.bio,
          introAnswers: answers,
          badges: prof.selectedBadges,
          headerAccent: prof.headerAccent,
          signature: prof.customSignature,
          isIntroMode: true,
        });
        ctx.db.p2.bumpMetric(interaction.guild.id, "cards_generated");

        const introChId = cfg.phase2.profiles.introChannelId;
        const introCh = introChId ? (interaction.guild.channels.cache.get(introChId) as TextChannel | undefined) : null;
        if (introCh?.isTextBased()) {
          await introCh.send({
            content: `👋 Halo semuanya, yuk kenalan sama <@${interaction.user.id}>!`,
            files: [new AttachmentBuilder(png, { name: "intro-card.png" })],
          });
          await interaction.editReply({
            content: `✅ Kartu Kenalanmu berhasil diposting ke <#${introCh.id}> dan tersimpan di Member Portal (${getPublicSlugUrl(ctx.env.publicUrl, cfg)})!`,
          });
        } else {
          await interaction.editReply({
            content: "✅ Kartu Kenalanmu tersimpan di profil!",
            files: [new AttachmentBuilder(png, { name: "intro-card.png" })],
          });
        }
      },
    },
  ],
  buttons: [
    {
      customId: "profiles:idcard:",
      matchPrefix: true,
      moduleId: "profiles",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const targetId = interaction.customId.split(":")[2];
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const prof = ctx.db.p2.getProfile(interaction.guild.id, targetId);
        const u = await ctx.client.users.fetch(targetId).catch(() => null);
        const booster = ctx.db.p2.getBoosterRole(interaction.guild.id, targetId);
        const png = await renderMemberIdCardPng({
          config: cfg,
          displayName: prof?.displayName || u?.username || "Member",
          username: prof?.username || u?.username || "member",
          avatarUrl: u?.displayAvatarURL({ extension: "png", size: 256 }),
          memberNumber: prof?.memberNumber ?? 1,
          joinedAt: prof?.joinedAt || new Date().toISOString(),
          statusBadge: booster && !booster.graceUntil ? "💎 VIP Booster" : "✨ Official Member",
        });
        await interaction.editReply({ files: [new AttachmentBuilder(png, { name: "member-id.png" })] });
      },
    },
    {
      customId: "profiles:duo_accept:",
      matchPrefix: true,
      moduleId: "profiles",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const duoId = interaction.customId.split(":")[2];
        const ok = ctx.db.p2.acceptDuoInvite(duoId, interaction.user.id);
        if (!ok) {
          await interaction.reply({ content: "Hanya member yang diundang yang bisa menerima ajakan Duo ini.", flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.update({
          content: `🎉 Selamat! **Bestie/Duo** resmi terbentuk! Cek kartu kalian lewat \`/duo kartu\`!`,
          components: [],
        });
      },
    },
  ],
};
