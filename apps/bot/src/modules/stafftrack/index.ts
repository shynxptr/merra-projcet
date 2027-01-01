import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  type GuildMember,
  type TextBasedChannel,
} from "discord.js";
import type { GuildConfig, StaffTrackerConfig } from "@merra/shared";
import type { BotContext, MerraModule } from "../../core/types.js";
import { getWibDate, getWibHour } from "../../core/phase4-ops-db.js";
import { buildV2Card, buildV2Update } from "../../core/v2-ui.js";

const lastStaffMsg = new Map<string, { text: string; at: number }>();
const channelStreak = new Map<string, { userId: string; count: number }>();

export function validateStaffChatMessage(
  content: string,
  cfg: StaffTrackerConfig
): { valid: boolean; wordCount: number; reason?: string } {
  const trimmed = content.trim();
  if (!trimmed) return { valid: false, wordCount: 0, reason: "empty" };
  if (/^[!/?.$-]/.test(trimmed)) return { valid: false, wordCount: 0, reason: "command" };

  // Strip URLs, Discord mentions, custom emojis, and symbols
  const cleaned = trimmed
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/<a?:\w+:\d+>/g, " ")
    .replace(/<[@#]&?!?\d+>/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim();

  const words = cleaned.split(/\s+/).filter((w) => w.length >= 2);
  if (words.length < cfg.minWords) {
    return { valid: false, wordCount: words.length, reason: "min_words" };
  }

  // Reject repeated same-word spam ("tes tes tes tes")
  const uniqueLower = new Set(words.map((w) => w.toLowerCase()));
  if (uniqueLower.size <= Math.max(1, Math.floor(words.length / 3))) {
    return { valid: false, wordCount: words.length, reason: "repeated_words" };
  }

  return { valid: true, wordCount: words.length };
}

function isStaffMember(member: GuildMember | null, cfg: StaffTrackerConfig): boolean {
  if (!member || member.user.bot) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  const roleSet = new Set([
    ...cfg.staffRoleIds,
    ...cfg.divisions.map((d) => d.roleId).filter(Boolean),
  ]);
  return member.roles.cache.some((r) => roleSet.has(r.id));
}

function detectDivision(member: GuildMember, cfg: StaffTrackerConfig): { name: string; target: number } {
  for (const div of cfg.divisions) {
    if (div.roleId && member.roles.cache.has(div.roleId)) {
      return { name: div.name, target: div.dailyChatTarget || cfg.defaultDailyChatTarget };
    }
  }
  return { name: "Staff", target: cfg.defaultDailyChatTarget };
}

export function buildStaffHubPayload(cfg: GuildConfig) {
  const serverName = cfg.brand.serverName || "Server";
  return buildV2Card({
    accentColor: cfg.brand.primaryColor || 0x7c83fd,
    eyebrow: `${serverName} · Staff Operations Hub`,
    title: "🛡️ Pusat Operasional & Kehadiran Staff",
    description:
      "Kelola status jaga, pengajuan cuti/izin, pantau KPI pribadi, atau kirim masukan anonim langsung ke Owner — semua 1-klik di bawah ini.",
    sections: [
      {
        text: "**🟢 Mulai Jaga (On-Duty)**\nPasang badge On-Duty agar member tahu kamu sedang siaga & otomatis mencatat kehadiran hari ini.",
        button: new ButtonBuilder()
          .setCustomId("st_duty:on")
          .setLabel("On-Duty")
          .setEmoji("🟢")
          .setStyle(ButtonStyle.Success),
      },
      {
        text: "**🔴 Selesai Jaga (Off-Duty)**\nLepas badge On-Duty & simpan total durasi sesi jagamu ke catatan KPI.",
        button: new ButtonBuilder()
          .setCustomId("st_duty:off")
          .setLabel("Off-Duty")
          .setEmoji("🔴")
          .setStyle(ButtonStyle.Secondary),
      },
      {
        text: "**📊 Kartu KPI & Kehadiran Saya**\nLihat kehadiran 7 hari, durasi Online/DND, chat valid, tiket, mod case, & Kudos.",
        button: new ButtonBuilder()
          .setCustomId("st_my_kpi")
          .setLabel("Lihat KPI")
          .setEmoji("📊")
          .setStyle(ButtonStyle.Primary),
      },
      {
        text: "**💌 Kotak Curhat Anonim ke Owner**\nSampaikan masukan, kendala tim, atau saran internal secara 100% anonim.",
        button: new ButtonBuilder()
          .setCustomId("st_curhat_open")
          .setLabel("Kirim Anonim")
          .setEmoji("💌")
          .setStyle(ButtonStyle.Secondary),
      },
    ],
    footer: `${serverName} · Hybrid Attendance (Anti-Invisible & Anti-AFK)`,
  });
}

function formatHoursMins(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}j ${m}m`;
}

function buildProgressBar(current: number, target: number): string {
  if (target <= 0) return "";
  const pct = Math.min(100, Math.round((current / target) * 100));
  const filled = Math.round(pct / 10);
  return `\`[${"█".repeat(filled)}${"░".repeat(10 - filled)}]\` ${current}/${target} (${pct}%)`;
}

let presenceTicker: ReturnType<typeof setInterval> | null = null;
const ghostAlertSent = new Set<string>();

export const stafftrackModule: MerraModule = {
  id: "stafftrack",
  name: "Staff Attendance, Duty & Ops",
  description:
    "Hybrid presence + active KPI, On-Duty/Off-Duty, LOA cuti, Memo read-receipt, Action Items, Kudos & Anon Feedback.",

  async onInit(ctx: BotContext) {
    // 1. Track valid staff chats + member hourly heatmap
    ctx.client.on(Events.MessageCreate, async (message) => {
      if (message.author.bot || !message.guild || !message.member) return;
      const cfg = ctx.db.getGuildConfig(message.guild.id);
      if (!cfg.modules.stafftrack?.enabled) return;
      const stCfg = cfg.phase4.stafftrack;
      const hour = getWibHour();

      const staff = isStaffMember(message.member, stCfg);
      if (!staff) {
        ctx.db.p4ops.bumpHeatmap(message.guild.id, hour, 1, 0);
        return;
      }

      // Check channel filter (if configured)
      if (stCfg.generalChannelIds.length > 0 && !stCfg.generalChannelIds.includes(message.channelId)) {
        return;
      }

      // Anti-monolog streak & cooldown check
      const streakKey = `${message.guild.id}:${message.channelId}`;
      const prevStreak = channelStreak.get(streakKey);
      const nextCount = prevStreak && prevStreak.userId === message.author.id ? prevStreak.count + 1 : 1;
      channelStreak.set(streakKey, { userId: message.author.id, count: nextCount });
      if (nextCount > stCfg.antiMonologMaxStreak) return;

      const userKey = `${message.guild.id}:${message.author.id}`;
      const prev = lastStaffMsg.get(userKey);
      const now = Date.now();
      if (prev) {
        if (now - prev.at < stCfg.antiMonologCooldownSec * 1000) return;
        if (prev.text === message.content.trim().toLowerCase()) return;
      }

      const check = validateStaffChatMessage(message.content, stCfg);
      if (!check.valid) return;

      lastStaffMsg.set(userKey, { text: message.content.trim().toLowerCase(), at: now });
      const div = detectDivision(message.member, stCfg);
      ctx.db.p4ops.upsertStaffProfile({
        guildId: message.guild.id,
        userId: message.author.id,
        username: message.author.username,
        division: div.name,
        lastActiveAt: new Date().toISOString(),
      });
      ctx.db.p4ops.bumpStaffDaily(message.guild.id, message.author.id, {
        present: true,
        validChats: 1,
      });
      ctx.db.p4ops.addStaffChatLog({
        guildId: message.guild.id,
        userId: message.author.id,
        username: message.author.username,
        channelId: message.channelId,
        messageId: message.id,
        messageUrl: message.url,
        content: message.content,
        wordCount: check.wordCount,
      });

      // Cross-server log bridge (optional)
      if (stCfg.crossServerLogChannelId) {
        const logCh = await ctx.client.channels.fetch(stCfg.crossServerLogChannelId).catch(() => null);
        if (logCh && logCh.isTextBased() && "send" in logCh) {
          await (logCh as TextBasedChannel & { send: Function })
            .send(
              buildV2Card({
                accentColor: cfg.brand.primaryColor,
                eyebrow: `${cfg.brand.serverName} · Bukti Chat Staff`,
                sections: [
                  {
                    text: `**${message.author.username}** (${div.name}) di <#${message.channelId}>\n> ${message.content.slice(0, 260)}`,
                    button: new ButtonBuilder()
                      .setLabel("Lihat Pesan")
                      .setStyle(ButtonStyle.Link)
                      .setURL(message.url),
                  },
                ],
              })
            )
            .catch(() => {});
        }
      }
    });

    // 2. Presence + Voice + LOA Expiry 60s Ticker (Hybrid Attendance)
    presenceTicker = setInterval(async () => {
      try {
        const today = getWibDate();
        const hour = getWibHour();
        for (const guild of ctx.client.guilds.cache.values()) {
          const cfg = ctx.db.getGuildConfig(guild.id);
          if (!cfg.modules.stafftrack?.enabled) continue;
          const stCfg = cfg.phase4.stafftrack;

          let onlineStaffCount = 0;
          for (const member of guild.members.cache.values()) {
            if (!isStaffMember(member, stCfg)) continue;
            const status = member.presence?.status;
            const inVoice = Boolean(member.voice.channelId);
            if (status === "online" || status === "dnd" || status === "idle" || inVoice) {
              const div = detectDivision(member, stCfg);
              ctx.db.p4ops.upsertStaffProfile({
                guildId: guild.id,
                userId: member.id,
                username: member.user.username,
                division: div.name,
              });
              ctx.db.p4ops.bumpStaffDaily(guild.id, member.id, {
                present: status === "online" || status === "dnd" || inVoice,
                onlineMinutes: status === "online" ? 1 : 0,
                dndMinutes: status === "dnd" ? 1 : 0,
                idleMinutes: status === "idle" ? 1 : 0,
                voiceMinutes: inVoice ? 1 : 0,
              });
              if (status === "online" || status === "dnd") onlineStaffCount++;
            }
          }
          if (onlineStaffCount > 0) {
            ctx.db.p4ops.bumpHeatmap(guild.id, hour, 0, onlineStaffCount);
          }

          // Auto-expire finished LOAs
          const activeLoas = ctx.db.p4ops.listLoas(guild.id, true);
          const loaUserSet = new Set<string>();
          for (const loa of activeLoas) {
            if (loa.endDate < today) {
              ctx.db.p4ops.updateLoaStatus(guild.id, loa.id, "completed");
              if (stCfg.loaRoleId) {
                const m = await guild.members.fetch(loa.userId).catch(() => null);
                if (m) await m.roles.remove(stCfg.loaRoleId).catch(() => {});
              }
            } else {
              loaUserSet.add(loa.userId);
            }
          }

          // Auto Ghosting Push Alert (at most 1x per staff per WIB day)
          if (stCfg.ghostingAlertDays > 0 && stCfg.logChannelId) {
            const ghostCutoff = Date.now() - stCfg.ghostingAlertDays * 86_400_000;
            const profiles = ctx.db.p4ops.listStaffProfiles(guild.id);
            const ghostingList = profiles.filter((p) => {
              if (loaUserSet.has(p.userId)) return false;
              const lastTs = p.lastActiveAt ? Date.parse(p.lastActiveAt) : 0;
              if (!lastTs || lastTs >= ghostCutoff) return false;
              const alertKey = `${guild.id}:${p.userId}:${today}`;
              if (ghostAlertSent.has(alertKey)) return false;
              const kpi = ctx.db.p4ops.getStaffKpiSummary(guild.id, p.userId, 1);
              return !kpi.todayPresent;
            });
            if (ghostingList.length > 0) {
              const logCh = await guild.channels.fetch(stCfg.logChannelId).catch(() => null);
              if (logCh && logCh.isTextBased() && "send" in logCh) {
                for (const gStaff of ghostingList) {
                  ghostAlertSent.add(`${guild.id}:${gStaff.userId}:${today}`);
                }
                const lines = ghostingList
                  .slice(0, 10)
                  .map(
                    (gStaff) =>
                      `• <@${gStaff.userId}> (**${gStaff.username}** · ${gStaff.division}) — terakhir aktif \`${gStaff.lastActiveAt?.slice(0, 10) || "—"}\``
                  )
                  .join("\n");
                await (logCh as TextBasedChannel & { send: Function })
                  .send(
                    buildV2Card({
                      accentColor: 0xef4444,
                      eyebrow: `${cfg.brand.serverName} · Ghosting Alert`,
                      title: `👻 Deteksi Staff Tidak Aktif (> ${stCfg.ghostingAlertDays} Hari)`,
                      description: `${lines}\n\nStaff di atas tidak sedang LOA/Cuti. Mohon dicek kondisinya atau hubungi via DM.`,
                    })
                  )
                  .catch(() => {});
              }
            }
          }
        }
      } catch {
        // non-fatal ticker
      }
    }, 60_000);
  },

  async onShutdown() {
    if (presenceTicker) {
      clearInterval(presenceTicker);
      presenceTicker = null;
    }
  },

  commands: [
    {
      moduleId: "stafftrack",
      data: new SlashCommandBuilder()
        .setName("staffhub")
        .setDescription("🛡️ Kirim Panel Operasional & Kehadiran Staff (Components V2)"),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        await interaction.reply(buildStaffHubPayload(cfg));
      },
    },
    {
      moduleId: "stafftrack",
      data: new SlashCommandBuilder()
        .setName("staff-kpi")
        .setDescription("📊 Lihat Kartu KPI, Kehadiran Hybrid & Durasi Online Staff")
        .addUserOption((o) => o.setName("staff").setDescription("Pilih staff (opsional)").setRequired(false))
        .addIntegerOption((o) => o.setName("hari").setDescription("Rentang hari (default 7)").setMinValue(1).setMaxValue(30)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const target = interaction.options.getUser("staff") ?? interaction.user;
        const days = interaction.options.getInteger("hari") ?? 7;
        const profile = ctx.db.p4ops.getStaffProfile(interaction.guild.id, target.id);
        const kpi = ctx.db.p4ops.getStaffKpiSummary(interaction.guild.id, target.id, days);
        const activeLoa = ctx.db.p4ops
          .listLoas(interaction.guild.id, true)
          .find((l) => l.userId === target.id);
        const logs = ctx.db.p4ops.listStaffChatLogs(interaction.guild.id, target.id, 3);
        const targetChat = cfg.phase4.stafftrack.defaultDailyChatTarget;

        const statusBadge = activeLoa
          ? `🏖️ Cuti s/d ${activeLoa.endDate}`
          : profile?.isOnDuty
            ? "🟢 Sedang On-Duty"
            : kpi.todayPresent
              ? "✅ Hadir Hari Ini"
              : "⚪ Belum Tercatat Hari Ini";

        const progressLine = targetChat > 0 ? `\n**Target Chat Hari Ini:** ${buildProgressBar(kpi.todayChats, targetChat)}` : "";
        const trialLine = profile?.isTrial && profile.trialEndsAt ? `\n⏳ **Masa Trial s/d:** ${profile.trialEndsAt.slice(0, 10)}` : "";

        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Kartu KPI Staff (${days} Hari)`,
            title: `${target.username} · ${profile?.division ?? "Staff"}`,
            thumbnailUrl: target.displayAvatarURL({ extension: "png", size: 256 }),
            description: `**Status:** ${statusBadge}${trialLine}${progressLine}`,
            fields: [
              {
                name: "📅 Kehadiran & Durasi Online",
                value:
                  `• Hadir: **${kpi.daysPresent}/${days} hari**\n` +
                  `• Online: **${formatHoursMins(kpi.onlineMinutes)}** · DND: **${formatHoursMins(kpi.dndMinutes)}** · Idle: **${formatHoursMins(kpi.idleMinutes)}**`,
              },
              {
                name: "⚡ Kontribusi Nyata",
                value:
                  `• Chat Valid: **${kpi.validChats}** (Hari ini: ${kpi.todayChats}) · Voice: **${formatHoursMins(kpi.voiceMinutes)}**\n` +
                  `• Tiket: **${kpi.ticketsHandled}** · Mod Cases: **${kpi.modCases}** · Kudos: **⭐ ${profile?.kudosCount ?? 0}**`,
              },
              ...(logs.length
                ? [
                    {
                      name: "🔗 Bukti Chat Valid Terakhir",
                      value: logs
                        .map((l) => `• [Lihat Pesan](${l.messageUrl}) — *${l.content.slice(0, 60)}*`)
                        .join("\n"),
                    },
                  ]
                : []),
            ],
            ephemeral: true,
          })
        );
      },
    },
    {
      moduleId: "stafftrack",
      data: new SlashCommandBuilder()
        .setName("staff-izin")
        .setDescription("🏖️ Ajukan izin / cuti staff (bebas alert inaktif & auto-role Cuti)")
        .addStringOption((o) => o.setName("mulai").setDescription("Tanggal mulai (YYYY-MM-DD)").setRequired(true))
        .addStringOption((o) => o.setName("selesai").setDescription("Tanggal selesai (YYYY-MM-DD)").setRequired(true))
        .addStringOption((o) => o.setName("alasan").setDescription("Alasan izin/cuti").setRequired(true).setMaxLength(300)),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const start = interaction.options.getString("mulai", true).trim();
        const end = interaction.options.getString("selesai", true).trim();
        const reason = interaction.options.getString("alasan", true).trim();
        const loa = ctx.db.p4ops.createLoa({
          guildId: interaction.guild.id,
          userId: interaction.user.id,
          username: interaction.user.username,
          reason,
          startDate: start,
          endDate: end,
        });
        const loaRoleId = cfg.phase4.stafftrack.loaRoleId;
        if (loaRoleId) {
          await (interaction.member as GuildMember).roles.add(loaRoleId).catch(() => {});
        }
        await interaction.reply(
          buildV2Card({
            accentColor: 0x38bdf8,
            eyebrow: "Staff Leave of Absence (LOA)",
            title: `🏖️ Izin Cuti #${loa.id} Tercatat`,
            description: `**Staff:** <@${interaction.user.id}>\n**Periode:** \`${start}\` s/d \`${end}\`\n**Alasan:** ${reason}\n\nSelama periode ini kamu bebas dari alert inaktif.`,
            ephemeral: true,
          })
        );
      },
    },
    {
      moduleId: "stafftrack",
      data: new SlashCommandBuilder()
        .setName("staff-memo")
        .setDescription("📌 Kirim Memo Internal Staff dengan tombol konfirmasi 'Sudah Baca'")
        .addStringOption((o) => o.setName("judul").setDescription("Judul memo / SOP").setRequired(true).setMaxLength(120))
        .addStringOption((o) => o.setName("isi").setDescription("Isi pengumuman internal").setRequired(true).setMaxLength(1800)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const title = interaction.options.getString("judul", true);
        const content = interaction.options.getString("isi", true);
        const memo = ctx.db.p4ops.createMemo({
          guildId: interaction.guild.id,
          title,
          content,
          authorId: interaction.user.id,
          authorName: interaction.user.username,
          channelId: interaction.channelId,
        });
        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Memo Internal #${memo.id}`,
            title: `📌 ${memo.title}`,
            description: memo.content,
            sections: [
              {
                text: `**Konfirmasi Baca (Read Receipt)**\nSudah dibaca oleh **0 staff**. Klik tombol di kanan jika sudah membaca & paham.`,
                button: new ButtonBuilder()
                  .setCustomId(`st_memo_read:${memo.id}`)
                  .setLabel("Sudah Baca (0)")
                  .setEmoji("✅")
                  .setStyle(ButtonStyle.Success),
              },
            ],
            footer: `Dikirim oleh ${memo.authorName}`,
          })
        );
      },
    },
    {
      moduleId: "stafftrack",
      data: new SlashCommandBuilder()
        .setName("staff-task")
        .setDescription("📝 Buat Action Item / Tugas Rapat untuk Staff dengan tombol Selesai")
        .addUserOption((o) => o.setName("staff").setDescription("Penanggung jawab").setRequired(true))
        .addStringOption((o) => o.setName("tugas").setDescription("Deskripsi tugas").setRequired(true).setMaxLength(200))
        .addStringOption((o) => o.setName("deadline").setDescription("Deadline (misal 2027-01-10, opsional)").setRequired(false)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const staff = interaction.options.getUser("staff", true);
        const title = interaction.options.getString("tugas", true);
        const dueAt = interaction.options.getString("deadline") ?? null;
        const task = ctx.db.p4ops.createTask({
          guildId: interaction.guild.id,
          assigneeId: staff.id,
          assigneeName: staff.username,
          creatorName: interaction.user.username,
          title,
          dueAt,
        });
        await interaction.reply(
          buildV2Card({
            accentColor: 0xf59e0b,
            eyebrow: `${cfg.brand.serverName} · Action Item #${task.id}`,
            sections: [
              {
                text: `**📝 ${task.title}**\nPIC: <@${staff.id}>${dueAt ? ` · Deadline: \`${dueAt}\`` : ""}`,
                button: new ButtonBuilder()
                  .setCustomId(`st_task_done:${task.id}`)
                  .setLabel("Tandai Selesai")
                  .setEmoji("✅")
                  .setStyle(ButtonStyle.Success),
              },
            ],
            footer: `Dibuat oleh ${interaction.user.username}`,
          })
        );
      },
    },
    {
      moduleId: "stafftrack",
      data: new SlashCommandBuilder()
        .setName("staff-kudos")
        .setDescription("⭐ Beri apresiasi Kudos ke sesama Staff (untuk Staff of the Month)")
        .addUserOption((o) => o.setName("staff").setDescription("Staff yang diapresiasi").setRequired(true))
        .addStringOption((o) => o.setName("alasan").setDescription("Alasan apresiasi").setRequired(true).setMaxLength(250)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const target = interaction.options.getUser("staff", true);
        if (target.id === interaction.user.id) {
          await interaction.reply({ content: "❌ Tidak bisa memberi Kudos ke diri sendiri ya!", ephemeral: true });
          return;
        }
        const reason = interaction.options.getString("alasan", true);
        const monthlyTotal = ctx.db.p4ops.addKudos(
          interaction.guild.id,
          interaction.user.id,
          target.id,
          target.username,
          reason
        );
        await interaction.reply(
          buildV2Card({
            accentColor: 0xfbbf24,
            eyebrow: "Staff Kudos & Apresiasi",
            title: `⭐ +1 Kudos untuk ${target.username}!`,
            thumbnailUrl: target.displayAvatarURL({ extension: "png", size: 256 }),
            description: `<@${interaction.user.id}> mengapresiasi <@${target.id}>:\n> "${reason}"\n\nTotal Kudos bulan ini: **${monthlyTotal}⭐**`,
          })
        );
      },
    },
    {
      moduleId: "stafftrack",
      data: new SlashCommandBuilder()
        .setName("staff-curhat")
        .setDescription("💌 Kirim curhat / masukan internal secara 100% anonim ke Owner"),
      async execute(interaction) {
        const modal = new ModalBuilder()
          .setCustomId("st_modal_curhat")
          .setTitle("Kotak Curhat Internal Staff (Anonim)");
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("content")
              .setLabel("Tulis masukan / curhatmu (100% anonim)")
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1000)
          )
        );
        await interaction.showModal(modal);
      },
    },
  ],

  buttons: [
    {
      moduleId: "stafftrack",
      matchPrefix: true,
      customId: "st_duty:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const mode = interaction.customId.split(":")[1] === "on";
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const { sessionMinutes } = ctx.db.p4ops.toggleStaffDuty(
          interaction.guild.id,
          interaction.user.id,
          interaction.user.username,
          mode
        );
        const dutyRoleId = cfg.phase4.stafftrack.dutyRoleId;
        if (dutyRoleId) {
          const m = interaction.member as GuildMember;
          if (mode) await m.roles.add(dutyRoleId).catch(() => {});
          else await m.roles.remove(dutyRoleId).catch(() => {});
        }
        await interaction.reply(
          buildV2Card({
            accentColor: mode ? 0x10b981 : 0x64748b,
            eyebrow: "Status Jaga Staff",
            title: mode ? "🟢 Kamu Sekarang ON-DUTY!" : "🔴 Kamu Sekarang OFF-DUTY",
            description: mode
              ? "Kehadiran hari ini tercatat ✅. Selamat bertugas merangkul komunitas!"
              : `Terima kasih sudah bertugas! Durasi sesi jaga: **${formatHoursMins(sessionMinutes)}**.`,
            ephemeral: true,
          })
        );
      },
    },
    {
      moduleId: "stafftrack",
      customId: "st_my_kpi",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const profile = ctx.db.p4ops.getStaffProfile(interaction.guild.id, interaction.user.id);
        const kpi = ctx.db.p4ops.getStaffKpiSummary(interaction.guild.id, interaction.user.id, 7);
        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: "Ringkasan KPI 7 Hari Terakhir",
            title: `📊 ${interaction.user.username} (${profile?.division ?? "Staff"})`,
            thumbnailUrl: interaction.user.displayAvatarURL({ extension: "png", size: 256 }),
            description:
              `• **Kehadiran:** ${kpi.daysPresent}/7 hari (${kpi.todayPresent ? "✅ Hadir Hari Ini" : "⚪ Belum Hari Ini"})\n` +
              `• **Durasi Online:** ${formatHoursMins(kpi.onlineMinutes)} · DND: ${formatHoursMins(kpi.dndMinutes)} · Idle: ${formatHoursMins(kpi.idleMinutes)}\n` +
              `• **Chat Valid:** ${kpi.validChats} (Hari ini: ${kpi.todayChats}) · **Voice:** ${formatHoursMins(kpi.voiceMinutes)}\n` +
              `• **Kudos:** ⭐ ${profile?.kudosCount ?? 0}`,
            ephemeral: true,
          })
        );
      },
    },
    {
      moduleId: "stafftrack",
      customId: "st_curhat_open",
      async execute(interaction) {
        const modal = new ModalBuilder()
          .setCustomId("st_modal_curhat")
          .setTitle("Kotak Curhat Internal Staff (Anonim)");
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("content")
              .setLabel("Tulis masukan / curhatmu (100% anonim)")
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1000)
          )
        );
        await interaction.showModal(modal);
      },
    },
    {
      moduleId: "stafftrack",
      matchPrefix: true,
      customId: "st_memo_read:",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const memoId = Number(interaction.customId.split(":")[1]);
        const memo = ctx.db.p4ops.markMemoRead(interaction.guild.id, memoId, interaction.user.id);
        if (!memo) {
          await interaction.reply({ content: "❌ Memo tidak ditemukan.", ephemeral: true });
          return;
        }
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        await interaction.update(
          buildV2Update({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Memo Internal #${memo.id}`,
            title: `📌 ${memo.title}`,
            description: memo.content,
            sections: [
              {
                text: `**Konfirmasi Baca (Read Receipt)**\nSudah dibaca oleh **${memo.readBy.length} staff** (${memo.readBy.slice(0, 8).map((u) => `<@${u}>`).join(", ")}).`,
                button: new ButtonBuilder()
                  .setCustomId(`st_memo_read:${memo.id}`)
                  .setLabel(`Sudah Baca (${memo.readBy.length})`)
                  .setEmoji("✅")
                  .setStyle(ButtonStyle.Success),
              },
            ],
            footer: `Dikirim oleh ${memo.authorName}`,
          })
        );
      },
    },
    {
      moduleId: "stafftrack",
      matchPrefix: true,
      customId: "st_task_done:",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const taskId = Number(interaction.customId.split(":")[1]);
        ctx.db.p4ops.completeTask(interaction.guild.id, taskId);
        await interaction.update(
          buildV2Update({
            accentColor: 0x10b981,
            eyebrow: `Action Item #${taskId} · Selesai`,
            title: "✅ Tugas Telah Diselesaikan!",
            description: `Ditandai selesai oleh <@${interaction.user.id}>.`,
          })
        );
      },
    },
  ],

  modals: [
    {
      moduleId: "stafftrack",
      customId: "st_modal_curhat",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const content = interaction.fields.getTextInputValue("content").trim();
        const id = ctx.db.p4ops.addStaffAnonFeedback(interaction.guild.id, content);
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const ownerChId = cfg.phase4.stafftrack.curhatOwnerChannelId;
        if (ownerChId) {
          const ch = await interaction.guild.channels.fetch(ownerChId).catch(() => null);
          if (ch && ch.isTextBased() && "send" in ch) {
            await (ch as TextBasedChannel & { send: Function })
              .send(
                buildV2Card({
                  accentColor: 0xec4899,
                  eyebrow: `Kotak Curhat Anonim Staff #${id}`,
                  title: "💌 Masukan Internal Baru (100% Anonim)",
                  description: content,
                })
              )
              .catch(() => {});
          }
        }
        await interaction.reply({
          content: "💌 Terima kasih! Curhat/masukan internalmu sudah terkirim secara **100% anonim** ke Owner.",
          ephemeral: true,
        });
      },
    },
  ],
};
