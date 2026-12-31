import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type GuildMember,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";
import { isWithinHourWindow, safeSendMemberDM } from "../../core/phase2-helpers.js";
import { buildV2Card } from "../../core/v2-ui.js";

let inboxReminderTimer: NodeJS.Timeout | null = null;

export const announcementsModule: MerraModule = {
  id: "announcements",
  name: "Admin Inbox, Broadcast, Countdown & Pulse Check",
  description: "Pengingat DM Admin (dengan Quiet Hours), Community Countdown, Pulse Check, dan pengecekan kesehatan server.",
  onInit(ctx) {
    if (inboxReminderTimer) clearInterval(inboxReminderTimer);
    inboxReminderTimer = setInterval(async () => {
      try {
        // 1. Admin Inbox DM Reminder (respects Quiet Hours, e.g. 23:00-07:00 WIB)
        const pending = ctx.db.p2.listUnremindedPendingDrafts();
        for (const draft of pending) {
          const guild = ctx.client.guilds.cache.get(draft.guildId);
          if (!guild) continue;
          const cfg = ctx.db.getGuildConfig(guild.id, guild.name);
          const aCfg = cfg.phase2.announcements;
          if (!aCfg.adminDmRecipientIds.length) continue;
          if (
            aCfg.quietHours.enabled &&
            isWithinHourWindow(aCfg.quietHours.startHour, aCfg.quietHours.endHour, aCfg.quietHours.timezone)
          ) {
            continue; // Hold reminder until morning!
          }
          for (const adminId of aCfg.adminDmRecipientIds) {
            await safeSendMemberDM({
              ctx,
              guildId: guild.id,
              userId: adminId,
              title: `📬 Draft Baru di Admin Inbox (${guild.name})`,
              content: `Ada draft baru menunggu review kamu:\n**${draft.title}**\n${draft.summary}\n\nBuka **Admin Inbox** di Studio untuk Test Preview, Edit, atau Publish!`,
            });
          }
          ctx.db.p2.markInboxDraftReminded(draft.id);
        }

        // 2. Countdown 15-minute reminder loop
        for (const [, guild] of ctx.client.guilds.cache) {
          const cfg = ctx.db.getGuildConfig(guild.id, guild.name);
          for (const cd of cfg.phase2.announcements.countdowns) {
            if (!cd.enabled) continue;
            const diffMs = new Date(cd.targetAt).getTime() - Date.now();
            if (diffMs > 0 && diffMs <= 15 * 60_000) {
              const subs = ctx.db.p2.listCountdownSubscribers(guild.id, cd.id);
              for (const s of subs) {
                if (s.notified) continue;
                await safeSendMemberDM({
                  ctx,
                  guildId: guild.id,
                  userId: s.userId,
                  prefKey: "dmReminder",
                  title: `⏰ 15 Menit Lagi: ${cd.title}!`,
                  content: `Acara **${cd.title}** di **${guild.name}** akan dimulai sebentar lagi! ${cd.description || ""}`,
                });
                ctx.db.p2.markCountdownNotified(guild.id, cd.id, s.userId);
              }
            }
          }
        }
      } catch (err) {
        ctx.logger.error("Announcements scheduler error:", err);
      }
    }, 60_000);
  },
  onShutdown() {
    if (inboxReminderTimer) clearInterval(inboxReminderTimer);
  },
  commands: [
    {
      moduleId: "announcements",
      data: new SlashCommandBuilder().setName("pulse").setDescription("🌡️ Kirim Quick Community Pulse Check ke channel ini (Admin)"),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const member = interaction.member as GuildMember | null;
        if (!member?.permissions.has(PermissionFlagsBits.ManageGuild)) {
          await interaction.reply({ content: "Hanya admin yang bisa mengirim Pulse Check.", flags: MessageFlags.Ephemeral });
          return;
        }
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const pulse = cfg.phase2.announcements.pulseCheck;
        const row = new ActionRowBuilder<ButtonBuilder>();
        for (const opt of pulse.options.slice(0, 5)) {
          row.addComponents(
            new ButtonBuilder()
              .setCustomId(`announcements:pulse:${pulse.id}:${opt.key}`)
              .setLabel(`${opt.emoji} ${opt.label}`)
              .setStyle(ButtonStyle.Secondary)
          );
        }
        await interaction.reply(
          buildV2Card({
            accentColor: 0x34d399,
            eyebrow: `${cfg.brand.serverName} · Community Pulse Check`,
            title: `🌡️ ${pulse.question}`,
            description:
              "Klik 1 tombol di bawah untuk memberi sinyal singkat bagaimana suasana server minggu ini — 100% anonim & cepat!",
            components: [row],
          })
        );
      },
    },
    {
      moduleId: "announcements",
      data: new SlashCommandBuilder()
        .setName("countdown")
        .setDescription("⏰ Tampilkan Countdown Event dengan tombol 'Ingatkan Aku'"),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const active = cfg.phase2.announcements.countdowns.find((c) => c.enabled && new Date(c.targetAt).getTime() > Date.now());
        if (!active) {
          await interaction.reply({ content: "Belum ada countdown event aktif yang dijadwalkan admin.", flags: MessageFlags.Ephemeral });
          return;
        }
        const ts = Math.floor(new Date(active.targetAt).getTime() / 1000);
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`announcements:cd_sub:${active.id}`)
            .setLabel("🔔 Ingatkan Aku (15 menit sebelum mulai)")
            .setStyle(ButtonStyle.Primary)
        );
        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Event Countdown`,
            title: `⏰ ${active.title}`,
            description: `${active.description || "Jangan sampai ketinggalan!"}\n\n🗓️ **Waktu:** <t:${ts}:F> (<t:${ts}:R>)`,
            components: [row],
          })
        );
      },
    },
  ],
  buttons: [
    {
      customId: "announcements:pulse:",
      matchPrefix: true,
      moduleId: "announcements",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const [, , pulseId, optionKey] = interaction.customId.split(":");
        ctx.db.p2.castPulseVote(interaction.guild.id, pulseId, interaction.user.id, optionKey);
        const summary = ctx.db.p2.getPulseSummary(interaction.guild.id, pulseId);
        await interaction.reply({
          content: `✅ Terima kasih atas suaramu! Total respon minggu ini: **${summary.total} member**.`,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    {
      customId: "announcements:cd_sub:",
      matchPrefix: true,
      moduleId: "announcements",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cdId = interaction.customId.split(":")[2];
        const added = ctx.db.p2.subscribeCountdown(interaction.guild.id, cdId, interaction.user.id);
        await interaction.reply({
          content: added
            ? "🔔 Siap! Kamu akan diingatkan lewat DM 15 menit sebelum acara dimulai."
            : "✅ Kamu sudah masuk daftar pengingat untuk acara ini!",
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],
};
