import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  MessageFlags,
  SlashCommandBuilder,
  type GuildMember,
  type TextChannel,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";
import { getReadOnlyNotice, safeSendMemberDM } from "../../core/phase2-helpers.js";
import { buildV2Card } from "../../core/v2-ui.js";

function parseColor(hex: string): number {
  return Number.parseInt(hex.replace("#", ""), 16) || 0x7c83fd;
}

export function formatBoostDuration(boostSince: string | null): string {
  if (!boostSince) return "Baru saja";
  const diffMs = Math.max(0, Date.now() - new Date(boostSince).getTime());
  const days = Math.floor(diffMs / 86400_000);
  if (days < 30) return `${Math.max(1, days)} hari`;
  const months = Math.floor(days / 30);
  const remDays = days % 30;
  return remDays > 0 ? `${months} bulan ${remDays} hari` : `${months} bulan`;
}

export const boosterModule: MerraModule = {
  id: "booster",
  name: "Booster Experience & VIP Custom Role",
  description: "Custom role 2-warna, sharing teman, personal auto-react, grace period & arsip restore.",
  events: [
    // Detect boost start / stop (grace period + archive)
    {
      name: Events.GuildMemberUpdate,
      moduleId: "booster",
      async execute(ctx, oldMember, newMember) {
        if (newMember.partial) return;
        const cfg = ctx.db.getGuildConfig(newMember.guild.id, newMember.guild.name);
        const bCfg = cfg.phase2.booster;

        const wasBoosting = Boolean(oldMember.premiumSince);
        const isBoosting = Boolean(newMember.premiumSince);

        if (!wasBoosting && isBoosting) {
          // Boost started!
          const existing = ctx.db.p2.getBoosterRole(newMember.guild.id, newMember.id);
          ctx.db.p2.upsertBoosterRole({
            guildId: newMember.guild.id,
            userId: newMember.id,
            username: newMember.displayName,
            avatarUrl: newMember.displayAvatarURL({ extension: "png", size: 128 }),
            boostSince: newMember.premiumSince?.toISOString() ?? new Date().toISOString(),
            graceUntil: null,
          });

          if (bCfg.notifyChannelId) {
            const ch = newMember.guild.channels.cache.get(bCfg.notifyChannelId) as TextChannel | undefined;
            if (ch?.isTextBased()) {
              await ch
                .send(
                  buildV2Card({
                    accentColor: 0xf472b6,
                    eyebrow: `${newMember.guild.name} · Server Boost`,
                    title: "💎 Terima Kasih Sudah Boost Server!",
                    description:
                      `Terima kasih banyak <@${newMember.id}> telah memberikan **Server Boost** untuk **${newMember.guild.name}**! 🎉\n\n` +
                      `Kamu sekarang bisa mengatur **Custom Role 2-Warna**, **Auto-React Pribadi**, **Berbagi Role ke Teman**, dan **Custom Signature** lewat \`/booster\` atau Member Portal.`,
                  })
                )
                .catch(() => null);
            }
          }

          if (existing?.archived) {
            await safeSendMemberDM({
              ctx,
              guildId: newMember.guild.id,
              userId: newMember.id,
              prefKey: "dmReminder",
              title: "💎 Arsip Custom Role Booster Siap Dipulihkan",
              content:
                `Selamat datang kembali sebagai Booster di **${newMember.guild.name}**! ` +
                `Konfigurasi Custom Role lamamu (**${existing.roleName}**) tersimpan aman. Jalankan \`/booster restore\` untuk memulihkannya dalam 1 klik!`,
            });
          }
        } else if (wasBoosting && !isBoosting) {
          // Boost ended → start grace period & archive config
          const existing = ctx.db.p2.getBoosterRole(newMember.guild.id, newMember.id);
          if (existing) {
            const graceDays = bCfg.gracePeriodDays ?? 3;
            const graceUntil = new Date(Date.now() + graceDays * 86400_000).toISOString();
            ctx.db.p2.upsertBoosterRole({
              guildId: newMember.guild.id,
              userId: newMember.id,
              graceUntil,
              archived: {
                roleName: existing.roleName,
                colorPrimary: existing.colorPrimary,
                colorSecondary: existing.colorSecondary,
                iconUrl: existing.iconUrl,
                autoReactEmoji: existing.autoReactEmoji,
              },
            });
          }
        }
      },
    },
    // Personal Auto-React when a booster is mentioned
    {
      name: Events.MessageCreate,
      moduleId: "booster",
      async execute(ctx, message) {
        if (message.author.bot || !message.guild || message.mentions.users.size === 0) return;
        const cfg = ctx.db.getGuildConfig(message.guild.id, message.guild.name);
        if (!cfg.phase2.booster.allowPersonalAutoReact) return;

        for (const [uid] of message.mentions.users) {
          const rec = ctx.db.p2.getBoosterRole(message.guild.id, uid);
          if (rec?.autoReactEmoji && !rec.graceUntil) {
            await message.react(rec.autoReactEmoji).catch(() => null);
            break;
          }
        }
      },
    },
  ],
  commands: [
    {
      moduleId: "booster",
      data: new SlashCommandBuilder()
        .setName("booster")
        .setDescription("💎 Kelola Custom Role Booster, Auto-React, Sharing Teman & VIP Perks")
        .addSubcommand((sub) =>
          sub
            .setName("setup")
            .setDescription("Atur nama, warna gradasi (2-warna), dan icon Custom Role Booster")
            .addStringOption((o) => o.setName("nama").setDescription("Nama custom role").setRequired(true).setMaxLength(40))
            .addStringOption((o) => o.setName("warna").setDescription("Hex warna utama, misal #C084FC").setRequired(false))
            .addStringOption((o) => o.setName("warna_kedua").setDescription("Hex warna kedua (gradasi)").setRequired(false))
            .addStringOption((o) => o.setName("icon_url").setDescription("URL gambar PNG/JPG untuk icon role").setRequired(false))
        )
        .addSubcommand((sub) =>
          sub
            .setName("share")
            .setDescription("Bagikan Custom Role Booster kamu ke teman dekat")
            .addUserOption((o) => o.setName("teman").setDescription("Pilih teman").setRequired(true))
            .addStringOption((o) =>
              o
                .setName("aksi")
                .setDescription("Tambah atau lepas")
                .addChoices({ name: "➕ Bagikan", value: "add" }, { name: "➖ Lepas", value: "remove" })
                .setRequired(true)
            )
        )
        .addSubcommand((sub) =>
          sub
            .setName("autoreact")
            .setDescription("Atur emoji auto-react saat kamu di-mention (kosongkan untuk matikan)")
            .addStringOption((o) => o.setName("emoji").setDescription("Emoji standar atau custom").setRequired(false))
        )
        .addSubcommand((sub) =>
          sub
            .setName("signature")
            .setDescription("Atur custom footer/signature pada Kartu Profilmu")
            .addStringOption((o) => o.setName("teks").setDescription("Signature singkat").setRequired(true).setMaxLength(100))
        )
        .addSubcommand((sub) => sub.setName("restore").setDescription("Pulihkan arsip Custom Role Booster lama dalam 1 klik"))
        .addSubcommand((sub) => sub.setName("perks").setDescription("Lihat semua fasilitas VIP Booster di server ini")),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const bCfg = cfg.phase2.booster;
        const sub = interaction.options.getSubcommand();

        if (sub === "perks") {
          const rec = ctx.db.p2.getBoosterRole(interaction.guild.id, interaction.user.id);
          const perksList = bCfg.perksList.length
            ? bCfg.perksList.map((p) => `✦ **${p}**`).join("\n")
            : "✦ **Custom Role 2-Warna & Icon**\n✦ **Berbagi Role ke Teman**\n✦ **Personal Auto-React**\n✦ **Bonus Peluang Giveaway**\n✦ **Custom Profile Signature**";
          await interaction.reply(
            buildV2Card({
              accentColor: 0xf472b6,
              eyebrow: `${interaction.guild.name} · Booster VIP`,
              title: `💎 Fasilitas VIP Booster · ${interaction.guild.name}`,
              description: perksList,
              fields: [
                {
                  name: "Status Boost Kamu",
                  value: rec?.boostSince
                    ? `✨ Aktif Booster (**Lama Boost:** ${formatBoostDuration(rec.boostSince)})`
                    : "Belum aktif boost — boost server untuk membuka semua fasilitas di atas!",
                },
              ],
              ephemeral: true,
            })
          );
          return;
        }

        const ro = getReadOnlyNotice(cfg, "booster");
        if (ro) {
          await interaction.reply({ content: ro, flags: MessageFlags.Ephemeral });
          return;
        }

        const member = (await interaction.guild.members.fetch(interaction.user.id).catch(() => null)) as GuildMember | null;
        const isBooster = Boolean(member?.premiumSince || member?.permissions.has("Administrator"));
        if (!isBooster) {
          await interaction.reply({
            content: "💎 Fitur ini khusus untuk **Server Booster**! Cek semua keuntungannya lewat `/booster perks`.",
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (sub === "setup") {
          const roleName = interaction.options.getString("nama", true).trim();
          const colorPrimary = interaction.options.getString("warna") || "#C084FC";
          const colorSecondary = interaction.options.getString("warna_kedua") || "#F9A8D4";
          const iconUrl = interaction.options.getString("icon_url") || null;

          let existing = ctx.db.p2.getBoosterRole(interaction.guild.id, interaction.user.id);
          let roleId = existing?.roleId ?? null;
          let roleObj = roleId ? interaction.guild.roles.cache.get(roleId) : null;

          if (!roleObj) {
            roleObj = await interaction.guild.roles
              .create({
                name: roleName,
                color: parseColor(colorPrimary),
                reason: `Merra Booster Custom Role for ${interaction.user.tag}`,
              })
              .catch(() => null);
            roleId = roleObj?.id ?? null;
          } else {
            await roleObj.edit({ name: roleName, color: parseColor(colorPrimary) }).catch(() => null);
          }

          if (roleId && member && !member.roles.cache.has(roleId)) {
            await member.roles.add(roleId).catch(() => null);
          }

          ctx.db.p2.upsertBoosterRole({
            guildId: interaction.guild.id,
            userId: interaction.user.id,
            username: member?.displayName || interaction.user.username,
            avatarUrl: interaction.user.displayAvatarURL({ extension: "png", size: 128 }),
            roleId,
            roleName,
            colorPrimary,
            colorSecondary,
            iconUrl,
            boostSince: member?.premiumSince?.toISOString() ?? existing?.boostSince ?? new Date().toISOString(),
            graceUntil: null,
          });

          await interaction.reply({
            content: `💎 Custom Role **${roleName}** (${colorPrimary} → ${colorSecondary}) berhasil disimpan & dipasang!`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (sub === "share") {
          const friend = interaction.options.getUser("teman", true);
          const action = interaction.options.getString("aksi", true);
          const rec = ctx.db.p2.getBoosterRole(interaction.guild.id, interaction.user.id);
          if (!rec?.roleId) {
            await interaction.reply({ content: "Buat Custom Role dulu lewat `/booster setup` ya!", flags: MessageFlags.Ephemeral });
            return;
          }
          const maxSlots = bCfg.maxSharedFriends ?? 2;
          let shared = [...rec.sharedUserIds];
          const friendMember = await interaction.guild.members.fetch(friend.id).catch(() => null);

          if (action === "add") {
            if (!shared.includes(friend.id)) {
              if (shared.length >= maxSlots) {
                await interaction.reply({
                  content: `Slot berbagi role kamu sudah penuh (${maxSlots}/${maxSlots}). Lepas salah satu teman dulu ya!`,
                  flags: MessageFlags.Ephemeral,
                });
                return;
              }
              shared.push(friend.id);
            }
            if (friendMember) await friendMember.roles.add(rec.roleId).catch(() => null);
          } else {
            shared = shared.filter((id) => id !== friend.id);
            if (friendMember) await friendMember.roles.remove(rec.roleId).catch(() => null);
          }

          ctx.db.p2.upsertBoosterRole({ guildId: interaction.guild.id, userId: interaction.user.id, sharedUserIds: shared });
          await interaction.reply({
            content:
              action === "add"
                ? `🤝 Custom Role **${rec.roleName}** berhasil dibagikan ke <@${friend.id}> (${shared.length}/${maxSlots} slot).`
                : `✅ Custom Role dilepas dari <@${friend.id}> (${shared.length}/${maxSlots} slot).`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (sub === "autoreact") {
          const emoji = interaction.options.getString("emoji")?.trim() || null;
          ctx.db.p2.upsertBoosterRole({
            guildId: interaction.guild.id,
            userId: interaction.user.id,
            autoReactEmoji: emoji,
          });
          await interaction.reply({
            content: emoji
              ? `✨ Auto-React pribadi diatur ke ${emoji}! Setiap kali kamu di-mention, bot akan otomatis bereaksi.`
              : "🔕 Auto-React pribadi dinonaktifkan.",
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (sub === "signature") {
          const teks = interaction.options.getString("teks", true).trim();
          ctx.db.p2.upsertProfile({
            guildId: interaction.guild.id,
            userId: interaction.user.id,
            username: interaction.user.username,
            displayName: member?.displayName || interaction.user.username,
            customSignature: teks,
          });
          await interaction.reply({
            content: `✍️ Signature profilmu diatur ke: *${teks}*`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (sub === "restore") {
          const rec = ctx.db.p2.getBoosterRole(interaction.guild.id, interaction.user.id);
          if (!rec?.archived) {
            await interaction.reply({ content: "Tidak ada arsip Custom Role Booster untuk dipulihkan.", flags: MessageFlags.Ephemeral });
            return;
          }
          const arch = rec.archived as {
            roleName?: string;
            colorPrimary?: string;
            colorSecondary?: string;
            iconUrl?: string | null;
            autoReactEmoji?: string | null;
          };
          const roleObj = await interaction.guild.roles
            .create({
              name: arch.roleName || rec.roleName,
              color: parseColor(arch.colorPrimary || rec.colorPrimary),
              reason: "Merra 1-Click Booster Archive Restore",
            })
            .catch(() => null);
          if (roleObj && member) await member.roles.add(roleObj.id).catch(() => null);
          ctx.db.p2.upsertBoosterRole({
            guildId: interaction.guild.id,
            userId: interaction.user.id,
            roleId: roleObj?.id ?? rec.roleId,
            roleName: arch.roleName || rec.roleName,
            colorPrimary: arch.colorPrimary || rec.colorPrimary,
            colorSecondary: arch.colorSecondary || rec.colorSecondary,
            iconUrl: arch.iconUrl ?? null,
            autoReactEmoji: arch.autoReactEmoji ?? null,
            graceUntil: null,
            archived: null,
          });
          await interaction.reply({
            content: `🎉 Custom Role **${arch.roleName || rec.roleName}** berhasil dipulihkan dari arsip!`,
            flags: MessageFlags.Ephemeral,
          });
        }
      },
    },
  ],
};
