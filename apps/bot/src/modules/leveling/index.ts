import {
  AttachmentBuilder,
  ChannelType,
  Events,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type GuildMember,
  type TextChannel,
  type VoiceChannel,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";
import { renderLevelUpBannerPng, renderRankCardPng } from "../../core/phase3-canvas.js";
import { buildV2Card } from "../../core/v2-ui.js";

const chatCooldowns = new Map<string, number>();
let voiceXpTimer: NodeJS.Timeout | null = null;

function parseHexColor(hex: string): number {
  return Number.parseInt(hex.replace("#", ""), 16) || 0x7c83fd;
}

export const levelingModule: MerraModule = {
  id: "leveling",
  name: "3-Track Leveling, Streaks & Role Shop",
  description: "Chat/Voice/Overall XP terpisah, Daily & Voice Pair Streaks, Role Rewards, Level Points, /transfer & Custom Role Shop.",
  onInit(ctx) {
    if (voiceXpTimer) clearInterval(voiceXpTimer);
    voiceXpTimer = setInterval(async () => {
      try {
        const nowIso = new Date().toISOString();

        // 1. Voice XP + Voice Pair Streaks ticker (every 60s)
        for (const [, guild] of ctx.client.guilds.cache) {
          const cfg = ctx.db.getGuildConfig(guild.id, guild.name);
          if (!cfg.modules["leveling"]?.enabled) continue;
          const lCfg = cfg.phase3.leveling;
          const mult = lCfg.xpMultiplier || 1;

          for (const [, ch] of guild.channels.cache) {
            if (ch.type !== ChannelType.GuildVoice && ch.type !== ChannelType.GuildStageVoice) continue;
            if (lCfg.ignoredChannelIds.includes(ch.id)) continue;
            const vc = ch as VoiceChannel;
            const humans = Array.from(vc.members.values()).filter(
              (m) => !m.user.bot && !m.voice.selfDeaf && !m.voice.serverDeaf
            );
            if (humans.length < 2) continue;

            for (const m of humans) {
              const res = ctx.db.p3.addXp({
                guildId: guild.id,
                userId: m.id,
                username: m.displayName,
                avatarUrl: m.displayAvatarURL({ extension: "png", size: 128 }),
                track: "voice",
                amount: Math.round(lCfg.voiceXpPerMinute * mult),
                voiceMinutesDelta: 1,
                pointsPerLevelUp: lCfg.pointsPerLevelUp,
                milestoneInterval: lCfg.milestoneInterval,
                milestoneBonusPoints: lCfg.milestoneBonusPoints,
              });
              if (res.leveledUp) {
                for (const rw of lCfg.rewards) {
                  if ((rw.track === "voice" && res.newTrackLevel >= rw.level) || (rw.track === "overall" && res.newOverall >= rw.level)) {
                    if (!m.roles.cache.has(rw.roleId)) await m.roles.add(rw.roleId).catch(() => null);
                  }
                }
              }
            }

            // Record Voice Pair Streaks for pairs hanging out together
            if (lCfg.enableVoicePairStreaks) {
              for (let i = 0; i < humans.length; i++) {
                for (let j = i + 1; j < humans.length; j++) {
                  ctx.db.p3.recordVoicePairSession(
                    guild.id,
                    { id: humans[i].id, name: humans[i].displayName },
                    { id: humans[j].id, name: humans[j].displayName },
                    1
                  );
                }
              }
            }
          }
        }

        // 2. Auto-expire Role Shop Custom Roles
        const expired = ctx.db.p3.listExpiredRoleShopRoles(nowIso);
        for (const item of expired) {
          const guild = ctx.client.guilds.cache.get(item.guildId);
          if (guild && item.roleId) {
            const role = guild.roles.cache.get(item.roleId);
            if (role) await role.delete("Merra Role Shop Custom Role expired").catch(() => null);
          }
          ctx.db.p3.deactivateRoleShopRole(item.guildId, item.userId);
        }
      } catch (err) {
        ctx.logger.error("Leveling/Voice ticker error:", err);
      }
    }, 60_000);
  },
  onShutdown() {
    if (voiceXpTimer) clearInterval(voiceXpTimer);
  },
  events: [
    {
      name: Events.MessageCreate,
      moduleId: "leveling",
      async execute(ctx, message) {
        if (message.author.bot || !message.guild) return;
        const cfg = ctx.db.getGuildConfig(message.guild.id, message.guild.name);
        const lCfg = cfg.phase3.leveling;
        if (lCfg.ignoredChannelIds.includes(message.channelId)) return;

        const key = `${message.guild.id}:${message.author.id}`;
        const now = Date.now();
        if ((chatCooldowns.get(key) ?? 0) > now) return;
        chatCooldowns.set(key, now + lCfg.chatCooldownSeconds * 1000);

        const base =
          Math.floor(Math.random() * Math.max(1, lCfg.chatXpMax - lCfg.chatXpMin + 1)) + lCfg.chatXpMin;
        const amount = Math.round(base * (lCfg.xpMultiplier || 1));

        const res = ctx.db.p3.addXp({
          guildId: message.guild.id,
          userId: message.author.id,
          username: message.member?.displayName || message.author.username,
          avatarUrl: message.author.displayAvatarURL({ extension: "png", size: 128 }),
          track: "chat",
          amount,
          pointsPerLevelUp: lCfg.pointsPerLevelUp,
          milestoneInterval: lCfg.milestoneInterval,
          milestoneBonusPoints: lCfg.milestoneBonusPoints,
        });

        if (res.leveledUp) {
          // Grant role rewards
          if (message.member) {
            for (const rw of lCfg.rewards) {
              if ((rw.track === "chat" && res.newTrackLevel >= rw.level) || (rw.track === "overall" && res.newOverall >= rw.level)) {
                if (!message.member.roles.cache.has(rw.roleId)) {
                  await message.member.roles.add(rw.roleId).catch(() => null);
                }
              }
            }
          }

          const targetCh = (lCfg.announceChannelId
            ? message.guild.channels.cache.get(lCfg.announceChannelId)
            : message.channel) as TextChannel | undefined;
          if (targetCh?.isTextBased()) {
            const png = await renderLevelUpBannerPng({
              username: message.member?.displayName || message.author.username,
              avatarUrl: message.author.displayAvatarURL({ extension: "png", size: 256 }),
              track: "chat",
              newLevel: res.newTrackLevel,
              overallLevel: res.newOverall,
              pointsGained: res.pointsGained,
              accentColor: cfg.brand.primaryColor,
            });
            await targetCh
              .send({
                content: `🎉 Selamat <@${message.author.id}> naik ke **Chat Lv. ${res.newTrackLevel}** (Overall Lv. ${res.newOverall})! (+${res.pointsGained} Level Points 🪙)`,
                files: [new AttachmentBuilder(png, { name: "level-up.png" })],
              })
              .catch(() => null);
          }
        }
      },
    },
  ],
  commands: [
    // /rank — 3-Track Rank Card PNG
    {
      moduleId: "leveling",
      data: new SlashCommandBuilder()
        .setName("rank")
        .setDescription("📊 Lihat Kartu Rank 3-Track (Chat, Voice, Overall), Streak & Level Points")
        .addUserOption((o) => o.setName("member").setDescription("Pilih member (opsional)")),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.deferReply();
        const target = interaction.options.getUser("member") ?? interaction.user;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const stats = ctx.db.p3.getLevelUser(interaction.guild.id, target.id);
        const lb = ctx.db.p3.listLeaderboard(interaction.guild.id, "overall", 200);
        const rank = (lb.find((x) => x.userId === target.id)?.rank) ?? lb.length + 1;
        const musicPrefs = ctx.db.p3.getMusicUserPrefs(interaction.guild.id, target.id);

        const png = await renderRankCardPng({
          username: stats.username || target.username,
          avatarUrl: target.displayAvatarURL({ extension: "png", size: 256 }),
          rank,
          overallLevel: stats.overallLevel,
          chatLevel: stats.chatLevel,
          chatXp: stats.chatProgress.currentXp,
          chatNeeded: stats.chatProgress.neededXp,
          voiceLevel: stats.voiceLevel,
          voiceXp: stats.voiceProgress.currentXp,
          voiceNeeded: stats.voiceProgress.neededXp,
          dailyStreak: stats.dailyStreak,
          levelPoints: stats.levelPoints,
          accentColor: musicPrefs.accentColor || cfg.brand.primaryColor,
          serverName: interaction.guild.name,
        });
        await interaction.editReply({ files: [new AttachmentBuilder(png, { name: "rank-card.png" })] });
      },
    },
    // /leaderboard — Overall / Chat / Voice / Streak / Voice Pairs
    {
      moduleId: "leveling",
      data: new SlashCommandBuilder()
        .setName("leaderboard")
        .setDescription("🏆 Lihat papan peringkat 3-Track Leveling, Daily Streak & Voice Pair Streaks")
        .addStringOption((o) =>
          o
            .setName("kategori")
            .setDescription("Pilih track")
            .addChoices(
              { name: "🌟 Overall Level", value: "overall" },
              { name: "💬 Chat XP", value: "chat" },
              { name: "🎙️ Voice XP", value: "voice" },
              { name: "🔥 Daily Streak", value: "streak" },
              { name: "💞 Voice Pair Streaks", value: "pairs" }
            )
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const track = (interaction.options.getString("kategori") || "overall") as "overall" | "chat" | "voice" | "streak" | "pairs";
        if (track === "pairs") {
          const pairs = ctx.db.p3.listVoicePairStreaks(interaction.guild.id, undefined, 10);
          const desc = pairs.length
            ? pairs.map((p, i) => `**${i + 1}.** ${p.userAName} & ${p.userBName} — 🔥 **${p.streakDays} hari** (${p.totalMinutes} menit)`).join("\n")
            : "Belum ada Voice Pair Streak. Nongkrong bareng teman di voice untuk memulai streak!";
          await interaction.reply(
            buildV2Card({
              accentColor: 0xf97316,
              eyebrow: `${interaction.guild.name} · Voice Pair Streaks`,
              title: "💞 Top Voice Pair Streaks",
              description: desc,
            })
          );
          return;
        }
        const list = ctx.db.p3.listLeaderboard(interaction.guild.id, track, 10);
        const desc = list.length
          ? list
              .map(
                (u) =>
                  `**#${u.rank}** <@${u.userId}> — Overall Lv.**${u.overallLevel}** (💬 ${u.chatLevel} · 🎙️ ${u.voiceLevel} · 🔥 ${u.dailyStreak}d · 🪙 ${u.levelPoints} pts)`
              )
              .join("\n")
          : "Belum ada data leveling di server ini.";
        await interaction.reply(
          buildV2Card({
            accentColor: 0x7c83fd,
            eyebrow: `${interaction.guild.name} · 3-Track Leveling`,
            title: `🏆 Leaderboard (${track.toUpperCase()})`,
            description: desc,
          })
        );
      },
    },
    // /roleshop — Buy, Extend & Edit Custom Role using Level Points
    {
      moduleId: "leveling",
      data: new SlashCommandBuilder()
        .setName("roleshop")
        .setDescription("🛍️ Tukar Level Points menjadi Custom Role pribadi (2-warna) atau kelola role kamu")
        .addSubcommand((sub) => sub.setName("view").setDescription("Lihat paket durasi Role Shop & saldo Level Points kamu"))
        .addSubcommand((sub) =>
          sub
            .setName("buy")
            .setDescription("Beli & pasang Custom Role pribadi dengan Level Points")
            .addStringOption((o) => o.setName("nama").setDescription("Nama Custom Role").setRequired(true).setMaxLength(50))
            .addStringOption((o) => o.setName("warna").setDescription("Hex warna utama (misal #7C83FD)").setRequired(true))
            .addStringOption((o) => o.setName("warna_kedua").setDescription("Hex warna kedua opsional (gradasi)").setRequired(false))
            .addStringOption((o) =>
              o
                .setName("paket")
                .setDescription("Durasi paket")
                .addChoices({ name: "⏳ 7 Hari", value: "7d" }, { name: "🗓️ 14 Hari", value: "14d" }, { name: "🌟 28 Hari", value: "28d" })
                .setRequired(false)
            )
        )
        .addSubcommand((sub) =>
          sub
            .setName("extend")
            .setDescription("Perpanjang masa aktif Custom Role kamu")
            .addStringOption((o) =>
              o
                .setName("paket")
                .setDescription("Durasi tambahan")
                .addChoices({ name: "⏳ +7 Hari", value: "7d" }, { name: "🗓️ +14 Hari", value: "14d" }, { name: "🌟 +28 Hari", value: "28d" })
                .setRequired(true)
            )
        )
        .addSubcommand((sub) =>
          sub
            .setName("edit")
            .setDescription("Ubah nama atau warna Custom Role aktif kamu")
            .addStringOption((o) => o.setName("nama").setDescription("Nama baru").setRequired(false).setMaxLength(50))
            .addStringOption((o) => o.setName("warna").setDescription("Hex warna utama baru").setRequired(false))
            .addStringOption((o) => o.setName("warna_kedua").setDescription("Hex warna kedua baru").setRequired(false))
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const lCfg = cfg.phase3.leveling;
        const sub = interaction.options.getSubcommand();
        const stats = ctx.db.p3.getLevelUser(interaction.guild.id, interaction.user.id);
        const curRole = ctx.db.p3.getRoleShopCustomRole(interaction.guild.id, interaction.user.id);

        if (sub === "view") {
          const pkgLines = lCfg.shopPackages.map((p) => `• **${p.label}** — **${p.costPoints} Poin** (${p.days} hari)`).join("\n");
          await interaction.reply(
            buildV2Card({
              accentColor: 0x34d399,
              eyebrow: `${interaction.guild.name} · Level Points Shop`,
              title: "🛍️ Level Points Role Shop",
              description:
                `Saldo kamu: **🪙 ${stats.levelPoints} Level Points**\n` +
                (curRole?.active
                  ? `Custom Role aktif: **${curRole.roleName}** (berakhir <t:${Math.floor(new Date(curRole.expiresAt).getTime() / 1000)}:R>)\n\n`
                  : "\n") +
                `**Paket Tersedia:**\n${pkgLines}\n\nKelola juga lewat **Member Portal** (sama seperti Booster Studio)!`,
              ephemeral: true,
            })
          );
          return;
        }

        if (sub === "buy" || sub === "extend") {
          const pkgId = interaction.options.getString("paket") || "28d";
          const pkg = lCfg.shopPackages.find((p) => p.id === pkgId) ?? lCfg.shopPackages[0];
          const debit = ctx.db.p3.adjustLevelPoints(interaction.guild.id, interaction.user.id, -pkg.costPoints, interaction.user.username);
          if (!debit.ok) {
            await interaction.reply({
              content: `🪙 Level Points tidak cukup! Butuh **${pkg.costPoints} poin**, saldo kamu **${debit.balance} poin**.`,
              flags: MessageFlags.Ephemeral,
            });
            return;
          }

          const baseMs = curRole?.active && new Date(curRole.expiresAt).getTime() > Date.now() ? new Date(curRole.expiresAt).getTime() : Date.now();
          const maxMs = Date.now() + lCfg.maxStackDays * 86400_000;
          const expiresAt = new Date(Math.min(maxMs, baseMs + pkg.days * 86400_000)).toISOString();

          const roleName = interaction.options.getString("nama")?.trim() || curRole?.roleName || `${interaction.user.username}'s Role`;
          const colorPrimary = interaction.options.getString("warna")?.trim() || curRole?.colorPrimary || "#7C83FD";
          const colorSecondary = interaction.options.getString("warna_kedua")?.trim() || curRole?.colorSecondary || null;

          let roleId = curRole?.roleId ?? null;
          let roleObj = roleId ? interaction.guild.roles.cache.get(roleId) : null;
          if (!roleObj) {
            roleObj = await interaction.guild.roles
              .create({ name: roleName, color: parseHexColor(colorPrimary), reason: `Merra Role Shop for ${interaction.user.tag}` })
              .catch(() => null);
            roleId = roleObj?.id ?? null;
          } else {
            await roleObj.edit({ name: roleName, color: parseHexColor(colorPrimary) }).catch(() => null);
          }

          const member = (await interaction.guild.members.fetch(interaction.user.id).catch(() => null)) as GuildMember | null;
          if (roleId && member && !member.roles.cache.has(roleId)) {
            await member.roles.add(roleId).catch(() => null);
          }

          ctx.db.p3.upsertRoleShopCustomRole({
            guildId: interaction.guild.id,
            userId: interaction.user.id,
            username: interaction.user.username,
            roleId,
            roleName,
            colorPrimary,
            colorSecondary,
            expiresAt,
            active: true,
          });

          await interaction.reply({
            content: `🎉 Custom Role **${roleName}** aktif sampai <t:${Math.floor(new Date(expiresAt).getTime() / 1000)}:F>! Sisa saldo: **🪙 ${debit.balance} poin**.`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (sub === "edit") {
          if (!curRole?.active) {
            await interaction.reply({ content: "Kamu belum punya Custom Role aktif. Beli dulu lewat `/roleshop buy`!", flags: MessageFlags.Ephemeral });
            return;
          }
          const roleName = interaction.options.getString("nama")?.trim() || curRole.roleName;
          const colorPrimary = interaction.options.getString("warna")?.trim() || curRole.colorPrimary;
          const colorSecondary = interaction.options.getString("warna_kedua")?.trim() ?? curRole.colorSecondary;
          if (curRole.roleId) {
            const roleObj = interaction.guild.roles.cache.get(curRole.roleId);
            if (roleObj) await roleObj.edit({ name: roleName, color: parseHexColor(colorPrimary) }).catch(() => null);
          }
          ctx.db.p3.upsertRoleShopCustomRole({ ...curRole, roleName, colorPrimary, colorSecondary });
          await interaction.reply({ content: `✅ Custom Role diperbarui menjadi **${roleName}** (${colorPrimary})!`, flags: MessageFlags.Ephemeral });
        }
      },
    },
    // /transfer — Transfer Level Points to a friend
    {
      moduleId: "leveling",
      data: new SlashCommandBuilder()
        .setName("transfer")
        .setDescription("🪙 Kirim Level Points kamu ke teman di server")
        .addUserOption((o) => o.setName("teman").setDescription("Penerima poin").setRequired(true))
        .addIntegerOption((o) => o.setName("jumlah").setDescription("Jumlah poin").setRequired(true).setMinValue(1)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const target = interaction.options.getUser("teman", true);
        const amount = interaction.options.getInteger("jumlah", true);
        const res = ctx.db.p3.transferLevelPoints(
          interaction.guild.id,
          interaction.user.id,
          interaction.user.username,
          target.id,
          target.username,
          amount
        );
        if (!res.ok) {
          await interaction.reply({ content: `⚠️ ${res.error}`, flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.reply({
          content: `🪙 **Transfer Berhasil!** <@${interaction.user.id}> mengirim **${amount} Level Points** ke <@${target.id}> (sisa saldo: ${res.senderBalance} poin).`,
        });
      },
    },
  ],
};
