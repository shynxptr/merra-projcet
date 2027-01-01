import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type Guild,
  type GuildMember,
  type TextBasedChannel,
} from "discord.js";
import {
  renderModTemplate,
  resolveModPointTier,
  type GuildConfig,
  type ModerationConfig,
  type ModRuleAyat,
} from "@merra/shared";
import type { BotContext, MerraModule } from "../../core/types.js";
import type { MerraDatabase } from "../../core/database.js";
import type { ModCaseRecord } from "../../core/phase4-db.js";
import { buildV2Card } from "../../core/v2-ui.js";

function isModAllowed(member: GuildMember, cfg: ModerationConfig): boolean {
  if (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild) ||
    member.permissions.has(PermissionFlagsBits.ModerateMembers)
  ) {
    return true;
  }
  const allowed = new Set([...cfg.modRoleIds, ...cfg.approverRoleIds]);
  return member.roles.cache.some((r) => allowed.has(r.id));
}

function isApproverAllowed(member: GuildMember, cfg: ModerationConfig): boolean {
  if (
    member.guild.ownerId === member.id ||
    member.permissions.has(PermissionFlagsBits.Administrator)
  ) {
    return true;
  }
  return member.roles.cache.some((r) => cfg.approverRoleIds.includes(r.id));
}

function isProtectedTarget(member: GuildMember | null, cfg: ModerationConfig): boolean {
  if (!member) return false;
  if (member.guild.ownerId === member.id) return true;
  const protectedIds = new Set([
    ...cfg.protectedRoleIds,
    ...cfg.modRoleIds,
    ...cfg.approverRoleIds,
  ]);
  return member.roles.cache.some((r) => protectedIds.has(r.id));
}

export function buildModPanelPayload(cfg: GuildConfig) {
  const modCfg = cfg.phase4.moderation;
  const serverName = cfg.brand.serverName || "Server";
  const tierLines = [...modCfg.pointTiers]
    .sort((a, b) => a.minPoints - b.minPoints)
    .map((t) => {
      const resetTxt = t.resetDays ? `Reset ${t.resetDays} hari` : "Permanen";
      const twoKey = t.requireTwoKey && modCfg.enableTwoKeyApproval ? " • Two-Key" : "";
      return `• \`${t.minPoints} Poin\` → **${t.actionLabel}** *(${resetTxt}${twoKey})*`;
    });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("mod_btn_action")
      .setLabel("Tindak Member")
      .setEmoji("⚖️")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("mod_btn_check")
      .setLabel("Cek Poin & Riwayat")
      .setEmoji("🔍")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("mod_btn_appeal")
      .setLabel("Banding / Cabut Poin")
      .setEmoji("🕊️")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("mod_btn_staff_eval")
      .setLabel("Evaluasi Staff (Bab V)")
      .setEmoji("🛡️")
      .setStyle(ButtonStyle.Secondary)
  );

  return buildV2Card({
    accentColor: cfg.brand.primaryColor || 0x6366f1,
    eyebrow: `${serverName} · Moderation Desk`,
    title: renderModTemplate(modCfg.panelTitle, { server_name: serverName }).slice(0, 256),
    description: [
      renderModTemplate(modCfg.panelDescription, { server_name: serverName }),
      "",
      "📌 **Akumulasi Poin & Eskalasi Sanksi:**",
      ...tierLines,
    ].join("\n"),
    components: [row],
    footer: renderModTemplate(modCfg.panelFooter, { server_name: serverName }),
  });
}

export async function applyDiscordSanction(params: {
  guild: Guild;
  cfg: GuildConfig;
  record: ModCaseRecord;
}): Promise<{ discordApplied: boolean; discordError?: string; dmSent: boolean }> {
  const { guild, cfg, record } = params;
  const modCfg = cfg.phase4.moderation;
  const serverName = cfg.brand.serverName || guild.name;
  const tier = resolveModPointTier(modCfg, record.totalPointsAfter);
  const resetLabel = tier.resetDays ? `${tier.resetDays} Hari` : "Permanen";

  const nativeReason = renderModTemplate(modCfg.templates.nativeReason, {
    pasal: record.pasalLabel,
    points: record.pointsAdded,
    action: record.actionLabel,
    reason: record.reason,
    moderator: record.moderatorName,
    server_name: serverName,
  }).slice(0, 500);

  let dmSent = false;
  if (modCfg.sendMemberDm) {
    try {
      const user = await guild.client.users.fetch(record.targetUserId);
      const dmText = renderModTemplate(modCfg.templates.memberDmNotice, {
        server_name: serverName,
        user: `<@${record.targetUserId}>`,
        pasal: record.pasalLabel,
        category: tier.categoryLabel,
        reason: record.reason,
        points: record.pointsAdded,
        total_points: Math.min(modCfg.maxPoints, record.totalPointsAfter),
        max_points: modCfg.maxPoints,
        action: record.actionLabel,
        reset: resetLabel,
      });
      await user.send({ content: dmText.slice(0, 2000) });
      dmSent = true;
    } catch {
      dmSent = false;
    }
  }

  let discordApplied = false;
  let discordError: string | undefined;
  try {
    const targetMember = await guild.members.fetch(record.targetUserId).catch(() => null);
    if (record.actionType === "warning") {
      discordApplied = true;
    } else if (record.actionType === "timeout_1h" || record.actionType === "timeout_24h") {
      const minutes = tier.timeoutMinutes ?? (record.actionType === "timeout_24h" ? 1440 : 60);
      if (targetMember) {
        await targetMember.timeout(minutes * 60 * 1000, nativeReason);
        discordApplied = true;
      } else {
        discordError = "Member tidak ditemukan di server untuk timeout.";
      }
    } else if (record.actionType === "kick") {
      if (targetMember) {
        await targetMember.kick(nativeReason);
        discordApplied = true;
      } else {
        discordError = "Member tidak ditemukan di server untuk kick.";
      }
    } else if (
      record.actionType === "temp_ban_7d" ||
      record.actionType === "temp_ban_14d" ||
      record.actionType === "perm_ban"
    ) {
      await guild.members.ban(record.targetUserId, { reason: nativeReason });
      discordApplied = true;
    }
  } catch (err) {
    discordError = err instanceof Error ? err.message : "Gagal mengeksekusi aksi Discord.";
  }

  return { discordApplied, discordError, dmSent };
}

export async function postModCaseLog(params: {
  guild: Guild;
  cfg: GuildConfig;
  record: ModCaseRecord;
  pending?: boolean;
}): Promise<string | null> {
  const { guild, cfg, record, pending } = params;
  const modCfg = cfg.phase4.moderation;
  const channelId = pending
    ? modCfg.approvalChannelId || modCfg.modLogChannelId
    : modCfg.modLogChannelId;
  if (!channelId) return null;

  const ch = await guild.channels.fetch(channelId).catch(() => null);
  if (!ch || !ch.isTextBased()) return null;

  const color = pending
    ? 0xf59e0b
    : record.actionType === "perm_ban"
      ? 0xef4444
      : record.actionType.startsWith("temp_ban") || record.actionType === "kick"
        ? 0xf97316
        : 0x6366f1;

  const fields = [
    { name: "Target", value: `<@${record.targetUserId}> (\`${record.targetUsername}\`)` },
    { name: "Moderator", value: `<@${record.moderatorId}> (\`${record.moderatorName}\`)` },
    { name: "Poin", value: `+${record.pointsAdded} → **${record.totalPointsAfter}/${modCfg.maxPoints}**` },
    { name: "Dasar Pasal", value: `${record.pasalLabel} (\`${record.ruleCode}\`)` },
    { name: "Alasan", value: record.reason.slice(0, 1000) },
  ];
  if (record.evidenceUrl) fields.push({ name: "Bukti", value: record.evidenceUrl.slice(0, 500) });
  if (record.approverName) fields.push({ name: "Approver (Key #2)", value: record.approverName });

  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  if (pending) {
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`mod_approve:${record.id}`)
          .setLabel("Setujui & Eksekusi")
          .setEmoji("✅")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`mod_reject:${record.id}`)
          .setLabel("Tolak")
          .setEmoji("✖️")
          .setStyle(ButtonStyle.Danger)
      )
    );
  }

  const sent = await (ch as TextBasedChannel & { send: Function }).send(
    buildV2Card({
      accentColor: color,
      eyebrow: pending ? "Two-Key Approval Queue" : "Moderation Case Log",
      title: pending
        ? `🔐 Two-Key Approval Diperlukan — Case #${record.id}`
        : `⚖️ Mod Case #${record.id} — ${record.actionLabel}`,
      fields,
      components,
    })
  );
  return sent?.id ?? null;
}

export async function createAndExecuteModCase(params: {
  db: MerraDatabase;
  guild: Guild | null;
  guildId: string;
  targetUserId: string;
  targetUsername: string;
  moderatorId: string;
  moderatorName: string;
  rule: ModRuleAyat;
  pointsAdded?: number;
  reason: string;
  evidenceUrl?: string | null;
  forceBypassTwoKey?: boolean;
}): Promise<{
  record: ModCaseRecord;
  pendingApproval: boolean;
  discordApplied: boolean;
  discordError?: string;
  dmSent: boolean;
}> {
  const { db, guild, guildId, targetUserId, targetUsername, moderatorId, moderatorName, rule, reason } =
    params;
  const cfg = db.getGuildConfig(guildId);
  const modCfg = cfg.phase4.moderation;

  const currentPoints = db.p4.getActivePointsForUser(guildId, targetUserId);
  const pointsAdded = Math.max(1, params.pointsAdded ?? rule.pointsOptions[0] ?? 1);
  const totalPointsAfter = currentPoints + pointsAdded;
  const tier = resolveModPointTier(modCfg, totalPointsAfter);

  const targetMember = guild ? await guild.members.fetch(targetUserId).catch(() => null) : null;
  const protectedTarget = isProtectedTarget(targetMember, modCfg);
  const needsTwoKey =
    !params.forceBypassTwoKey &&
    modCfg.enableTwoKeyApproval &&
    (tier.requireTwoKey || protectedTarget);

  const now = Date.now();
  const expiresAt = tier.resetDays
    ? new Date(now + tier.resetDays * 86_400_000).toISOString()
    : null;
  const unbanAt = tier.tempBanDays
    ? new Date(now + tier.tempBanDays * 86_400_000).toISOString()
    : null;

  const record = db.p4.createCase({
    guildId,
    targetUserId,
    targetUsername,
    moderatorId,
    moderatorName,
    ruleCode: rule.code,
    pasalLabel: `${rule.babLabel} — ${rule.pasalTitle}`,
    pointsAdded,
    totalPointsAfter,
    actionType: tier.actionType,
    actionLabel: tier.actionLabel,
    reason,
    evidenceUrl: params.evidenceUrl ?? null,
    status: needsTwoKey ? "pending_approval" : "executed",
    expiresAt,
    unbanAt,
  });

  // Auto-link Staff KPI: increment modCases for the handling moderator
  try {
    if (moderatorId) {
      db.p4ops.upsertStaffProfile({
        guildId,
        userId: moderatorId,
        username: moderatorName,
        lastActiveAt: new Date().toISOString(),
      });
      db.p4ops.bumpStaffDaily(guildId, moderatorId, { present: true, modCases: 1 });
    }
  } catch {
    // non-fatal KPI link
  }

  if (needsTwoKey) {
    if (guild) {
      const logId = await postModCaseLog({ guild, cfg, record, pending: true });
      if (logId) db.p4.updateCase(guildId, record.id, { logMessageId: logId });
    }
    return { record, pendingApproval: true, discordApplied: false, dmSent: false };
  }

  let discordApplied = false;
  let discordError: string | undefined;
  let dmSent = false;
  if (guild) {
    const res = await applyDiscordSanction({ guild, cfg, record });
    discordApplied = res.discordApplied;
    discordError = res.discordError;
    dmSent = res.dmSent;
    const logId = await postModCaseLog({ guild, cfg, record, pending: false });
    if (logId) db.p4.updateCase(guildId, record.id, { logMessageId: logId });
  }

  return { record, pendingApproval: false, discordApplied, discordError, dmSent };
}

let unbanTimer: ReturnType<typeof setInterval> | null = null;

export const moderationModule: MerraModule = {
  id: "moderation",
  name: "Moderation, Pasal-Pasal & Two-Key Cases",
  description:
    "Zero-hardcode Bab/Pasal/Ayat rulebook, point escalation, Two-Key approval, auto-unban & Staff Bab V eval.",

  async onInit(ctx: BotContext) {
    ctx.client.on(Events.MessageCreate, async (message) => {
      if (message.author.bot || !message.guild || !message.member) return;
      const text = message.content.trim().toLowerCase();
      if (text !== "!modpanel" && text !== "!mod") return;
      const cfg = ctx.db.getGuildConfig(message.guild.id);
      if (!cfg.modules.moderation?.enabled) return;
      if (!isModAllowed(message.member, cfg.phase4.moderation)) return;
      await message.reply(buildModPanelPayload(cfg)).catch(() => {});
    });

    unbanTimer = setInterval(async () => {
      try {
        const due = ctx.db.p4.listDueTempBans();
        for (const c of due) {
          const guild = ctx.client.guilds.cache.get(c.guildId);
          if (!guild) continue;
          await guild.members
            .unban(c.targetUserId, `Auto-Unban Temp Ban Case #${c.id}`)
            .catch(() => {});
          ctx.db.p4.updateCase(c.guildId, c.id, { unbannedAt: new Date().toISOString() });
        }
      } catch {
        // non-fatal background ticker
      }
    }, 5 * 60 * 1000);
  },

  async onShutdown() {
    if (unbanTimer) {
      clearInterval(unbanTimer);
      unbanTimer = null;
    }
  },

  commands: [
    {
      moduleId: "moderation",
      data: new SlashCommandBuilder()
        .setName("modpanel")
        .setDescription("⚖️ Kirim Panel Moderasi Pasal-Pasal & Two-Key ke channel ini (Moderator)"),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const member = interaction.member as GuildMember;
        if (!isModAllowed(member, cfg.phase4.moderation)) {
          await interaction.reply({
            content: "❌ Hanya Moderator/Admin yang bisa memasang Panel Moderasi.",
            ephemeral: true,
          });
          return;
        }
        await interaction.reply(buildModPanelPayload(cfg));
      },
    },
    {
      moduleId: "moderation",
      data: new SlashCommandBuilder()
        .setName("pasal")
        .setDescription("📜 Cari & baca Buku Peraturan Pasal-Pasal server ini")
        .addStringOption((o) =>
          o
            .setName("cari")
            .setDescription("Ketik nomor pasal / kata kunci (misal: Pasal 1, spam, doxxing)")
            .setRequired(false)
            .setAutocomplete(true)
        ),
      async autocomplete(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const q = interaction.options.getFocused().toLowerCase();
        const matches = cfg.phase4.moderation.rules
          .filter(
            (r) =>
              !q ||
              r.code.toLowerCase().includes(q) ||
              r.babLabel.toLowerCase().includes(q) ||
              r.pasalTitle.toLowerCase().includes(q) ||
              r.shortLabel.toLowerCase().includes(q) ||
              r.summary.toLowerCase().includes(q)
          )
          .slice(0, 25)
          .map((r) => ({
            name: `${r.code} • ${r.shortLabel}`.slice(0, 100),
            value: r.code,
          }));
        await interaction.respond(matches);
      },
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const modCfg = cfg.phase4.moderation;
        const serverName = cfg.brand.serverName || interaction.guild.name;
        const code = interaction.options.getString("cari");

        if (code) {
          const rule = modCfg.rules.find(
            (r) =>
              r.code.toLowerCase() === code.toLowerCase() ||
              r.babLabel.toLowerCase().includes(code.toLowerCase())
          );
          if (!rule) {
            await interaction.reply({ content: "❌ Pasal tidak ditemukan.", ephemeral: true });
            return;
          }
          await interaction.reply(
            buildV2Card({
              accentColor: cfg.brand.primaryColor || 0x6366f1,
              eyebrow: `${serverName} · Buku Peraturan Resmi`,
              title: `📜 ${rule.babLabel} — ${rule.pasalTitle}`,
              description: renderModTemplate(rule.summary, { server_name: serverName }),
              fields: [
                { name: "Kode", value: `\`${rule.code}\`` },
                { name: "Opsi Poin", value: `${rule.pointsOptions.join(" / ")} Poin` },
                ...(rule.extraNote ? [{ name: "Tindakan Tambahan", value: rule.extraNote }] : []),
              ],
            })
          );
          return;
        }

        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor || 0x6366f1,
            eyebrow: "Buku Peraturan Resmi",
            title: `📜 Buku Peraturan & Pasal — ${serverName}`,
            description: modCfg.babs
              .map((b) => {
                const count = modCfg.rules.filter((r) => r.bab === b.id).length;
                return `**${b.label}** (${count} ayat)\n${b.description}`;
              })
              .join("\n\n"),
            footer: "Gunakan /pasal cari:<kata kunci> untuk melihat detail ayat.",
          })
        );
      },
    },
    {
      moduleId: "moderation",
      data: new SlashCommandBuilder()
        .setName("tindak")
        .setDescription("⚖️ Tindak member sesuai Pasal-Pasal server (akumulasi poin & DM otomatis)")
        .addUserOption((o) => o.setName("member").setDescription("Member yang ditindak").setRequired(true))
        .addStringOption((o) =>
          o.setName("pasal").setDescription("Pilih Pasal/Ayat pelanggaran").setRequired(true).setAutocomplete(true)
        )
        .addStringOption((o) =>
          o.setName("alasan").setDescription("Kronologi / deskripsi kejadian").setRequired(true).setMaxLength(500)
        )
        .addIntegerOption((o) =>
          o.setName("poin").setDescription("Override jumlah poin (opsional)").setMinValue(1).setMaxValue(20)
        )
        .addStringOption((o) =>
          o.setName("bukti").setDescription("Link screenshot / pesan bukti (opsional)").setMaxLength(300)
        )
        .addBooleanOption((o) =>
          o.setName("peringatan_publik").setDescription("Kirim peringatan publik sopan di channel ini?")
        ),
      async autocomplete(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const q = interaction.options.getFocused().toLowerCase();
        const matches = cfg.phase4.moderation.rules
          .filter(
            (r) =>
              !q ||
              r.code.toLowerCase().includes(q) ||
              r.shortLabel.toLowerCase().includes(q) ||
              r.pasalTitle.toLowerCase().includes(q)
          )
          .slice(0, 25)
          .map((r) => ({ name: `${r.code} • ${r.shortLabel}`.slice(0, 100), value: r.code }));
        await interaction.respond(matches);
      },
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const modCfg = cfg.phase4.moderation;
        if (!isModAllowed(interaction.member as GuildMember, modCfg)) {
          await interaction.reply({ content: "❌ Hanya Moderator yang bisa memakai `/tindak`.", ephemeral: true });
          return;
        }
        const target = interaction.options.getUser("member", true);
        const code = interaction.options.getString("pasal", true);
        const reason = interaction.options.getString("alasan", true);
        const pointsOverride = interaction.options.getInteger("poin") ?? undefined;
        const evidenceUrl = interaction.options.getString("bukti") ?? null;
        const sendPublic = interaction.options.getBoolean("peringatan_publik") ?? false;

        const rule = modCfg.rules.find((r) => r.code === code);
        if (!rule) {
          await interaction.reply({ content: `❌ Kode pasal \`${code}\` tidak ditemukan.`, ephemeral: true });
          return;
        }

        await interaction.deferReply({ ephemeral: true });
        const result = await createAndExecuteModCase({
          db: ctx.db,
          guild: interaction.guild,
          guildId: interaction.guild.id,
          targetUserId: target.id,
          targetUsername: target.username,
          moderatorId: interaction.user.id,
          moderatorName: interaction.user.username,
          rule,
          pointsAdded: pointsOverride,
          reason,
          evidenceUrl,
        });

        if (sendPublic && !result.pendingApproval && interaction.channel && "send" in interaction.channel) {
          const pubText = renderModTemplate(modCfg.templates.publicWarning, {
            user: `<@${target.id}>`,
            server_name: cfg.brand.serverName || interaction.guild.name,
            pasal: `${rule.babLabel} — ${rule.pasalTitle}`,
          });
          await interaction.channel.send({ content: pubText.slice(0, 2000) }).catch(() => {});
        }

        await interaction.editReply({
          content: result.pendingApproval
            ? `🔐 **Case #${result.record.id} menunggu Two-Key Approval** (${result.record.actionLabel}, total ${result.record.totalPointsAfter} poin). Permintaan telah dikirim ke channel Approval.`
            : `✅ **Case #${result.record.id} tereksekusi!**\n• Target: <@${target.id}>\n• Pasal: **${result.record.pasalLabel}** (+${result.record.pointsAdded} → **${result.record.totalPointsAfter}/${modCfg.maxPoints} Poin**)\n• Sanksi: **${result.record.actionLabel}**\n• DM Member: ${result.dmSent ? "Terkirim" : "Tidak terkirim (DM tertutup)"}${result.discordError ? `\n• Catatan Discord: ${result.discordError}` : ""}`,
        });
      },
    },
    {
      moduleId: "moderation",
      data: new SlashCommandBuilder()
        .setName("cekpoin")
        .setDescription("🔍 Cek total poin pelanggaran aktif & riwayat case member")
        .addUserOption((o) => o.setName("member").setDescription("Pilih member (opsional)").setRequired(false)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const modCfg = cfg.phase4.moderation;
        const target = interaction.options.getUser("member") ?? interaction.user;
        const activePoints = ctx.db.p4.getActivePointsForUser(interaction.guild.id, target.id);
        const cases = ctx.db.p4.listCases(interaction.guild.id, { targetUserId: target.id, limit: 8 });

        const lines = cases.length
          ? cases.map(
              (c) =>
                `• **#${c.id}** [${c.status}] \`${c.ruleCode}\` (+${c.pointsAdded}p) — **${c.actionLabel}**: ${c.reason.slice(0, 80)}`
            )
          : ["✨ Bersih! Tidak ada catatan pelanggaran."];

        await interaction.reply(
          buildV2Card({
            accentColor: activePoints >= modCfg.maxPoints ? 0xef4444 : activePoints > 0 ? 0xf59e0b : 0x10b981,
            eyebrow: "Catatan Poin Pelanggaran",
            title: `🔍 ${target.username}`,
            description: `**Total Poin Aktif:** \`${activePoints}/${modCfg.maxPoints} Poin\`\n\n${lines.join("\n")}`,
            ephemeral: true,
          })
        );
      },
    },
    {
      moduleId: "moderation",
      data: new SlashCommandBuilder()
        .setName("banding")
        .setDescription("🕊️ Setujui banding, cabut poin case & kirim DM permohonan maaf (Approver)")
        .addIntegerOption((o) => o.setName("case_id").setDescription("Nomor ID Case").setRequired(true))
        .addStringOption((o) => o.setName("catatan").setDescription("Catatan banding").setRequired(true).setMaxLength(300)),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const modCfg = cfg.phase4.moderation;
        if (!isApproverAllowed(interaction.member as GuildMember, modCfg)) {
          await interaction.reply({ content: "❌ Hanya Koordinator/Approver yang bisa menyetujui banding.", ephemeral: true });
          return;
        }
        const caseId = interaction.options.getInteger("case_id", true);
        const note = interaction.options.getString("catatan", true);
        const existing = ctx.db.p4.getCaseById(interaction.guild.id, caseId);
        if (!existing) {
          await interaction.reply({ content: `❌ Case #${caseId} tidak ditemukan.`, ephemeral: true });
          return;
        }
        ctx.db.p4.updateCase(interaction.guild.id, caseId, {
          status: "appealed",
          approverId: interaction.user.id,
          approverName: interaction.user.username,
          appealNote: note,
        });

        try {
          const user = await interaction.client.users.fetch(existing.targetUserId);
          const dm = renderModTemplate(modCfg.templates.appealApprovedDm, {
            user: `<@${existing.targetUserId}>`,
            pasal: existing.pasalLabel,
            server_name: cfg.brand.serverName || interaction.guild.name,
          });
          await user.send({ content: dm.slice(0, 2000) });
        } catch {
          // ignore DM closed
        }

        await interaction.reply({
          content: `🕊️ Banding **Case #${caseId}** disetujui! Poin (+${existing.pointsAdded}) telah dicabut dari catatan <@${existing.targetUserId}>.`,
          ephemeral: true,
        });
      },
    },
  ],

  buttons: [
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_btn_action",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const modCfg = cfg.phase4.moderation;
        if (!isModAllowed(interaction.member as GuildMember, modCfg)) {
          await interaction.reply({ content: "❌ Khusus Moderator.", ephemeral: true });
          return;
        }
        const menu = new StringSelectMenuBuilder()
          .setCustomId("mod_sel_bab")
          .setPlaceholder("Pilih Bab Peraturan...")
          .addOptions(
            modCfg.babs.slice(0, 25).map((b) => ({
              label: b.label.slice(0, 100),
              description: (b.description || b.id).slice(0, 100),
              value: b.id,
            }))
          );
        await interaction.reply({
          content: "⚖️ **Langkah 1/3:** Pilih Bab pelanggaran:",
          components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
          ephemeral: true,
        });
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_btn_check",
      async execute(interaction) {
        const modal = new ModalBuilder().setCustomId("mod_modal_check").setTitle("Cek Poin & Riwayat Member");
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("target_id")
              .setLabel("Discord User ID Target")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          )
        );
        await interaction.showModal(modal);
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_btn_appeal",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isApproverAllowed(interaction.member as GuildMember, cfg.phase4.moderation)) {
          await interaction.reply({ content: "❌ Hanya Approver/Admin yang bisa memproses banding.", ephemeral: true });
          return;
        }
        const modal = new ModalBuilder().setCustomId("mod_modal_appeal").setTitle("Setujui Banding / Cabut Poin");
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("case_id")
              .setLabel("Nomor Case ID")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("note")
              .setLabel("Catatan Persetujuan Banding")
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
          )
        );
        await interaction.showModal(modal);
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_btn_staff_eval",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const modCfg = cfg.phase4.moderation;
        if (!isApproverAllowed(interaction.member as GuildMember, modCfg)) {
          await interaction.reply({ content: "❌ Evaluasi Staff (Bab V) khusus Owner/Koordinator.", ephemeral: true });
          return;
        }
        const menu = new StringSelectMenuBuilder()
          .setCustomId("mod_sel_staff_rule")
          .setPlaceholder("Pilih Pasal Internal Staff (Bab V)...")
          .addOptions(
            modCfg.staffRules.slice(0, 25).map((r) => ({
              label: r.title.slice(0, 100),
              description: r.defaultSanction.slice(0, 100),
              value: r.code,
            }))
          );
        await interaction.reply({
          content: "🛡️ Pilih Pasal Internal Staff yang dilanggar:",
          components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
          ephemeral: true,
        });
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_approve:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const modCfg = cfg.phase4.moderation;
        const member = interaction.member as GuildMember;
        if (!isApproverAllowed(member, modCfg)) {
          await interaction.reply({ content: "❌ Hanya Approver/Admin yang bisa menyetujui Two-Key.", ephemeral: true });
          return;
        }
        const caseId = Number(interaction.customId.split(":")[1]);
        const record = ctx.db.p4.getCaseById(interaction.guild.id, caseId);
        if (!record || record.status !== "pending_approval") {
          await interaction.reply({ content: "❌ Case ini tidak lagi menunggu persetujuan.", ephemeral: true });
          return;
        }
        if (record.moderatorId === interaction.user.id && interaction.guild.ownerId !== interaction.user.id) {
          await interaction.reply({
            content: "❌ Two-Key Approval wajib disetujui oleh Approver berbeda dari Moderator pengaju.",
            ephemeral: true,
          });
          return;
        }
        await interaction.deferReply({ ephemeral: true });
        const updated = ctx.db.p4.updateCase(interaction.guild.id, caseId, {
          status: "executed",
          approverId: interaction.user.id,
          approverName: interaction.user.username,
        })!;
        const res = await applyDiscordSanction({ guild: interaction.guild, cfg, record: updated });
        await interaction.editReply({
          content: `✅ **Two-Key Disetujui!** Case #${caseId} (${updated.actionLabel}) terhadap <@${updated.targetUserId}> telah dieksekusi.${res.discordError ? ` Catatan: ${res.discordError}` : ""}`,
        });
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_reject:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isApproverAllowed(interaction.member as GuildMember, cfg.phase4.moderation)) {
          await interaction.reply({ content: "❌ Khusus Approver/Admin.", ephemeral: true });
          return;
        }
        const caseId = Number(interaction.customId.split(":")[1]);
        const record = ctx.db.p4.getCaseById(interaction.guild.id, caseId);
        if (!record || record.status !== "pending_approval") {
          await interaction.reply({ content: "❌ Case tidak dalam status pending.", ephemeral: true });
          return;
        }
        ctx.db.p4.updateCase(interaction.guild.id, caseId, {
          status: "rejected",
          approverId: interaction.user.id,
          approverName: interaction.user.username,
        });
        await interaction.reply({
          content: `✖️ Permintaan Two-Key **Case #${caseId}** ditolak oleh <@${interaction.user.id}>.`,
          ephemeral: true,
        });
      },
    },
  ],

  selectMenus: [
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_sel_bab",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.isStringSelectMenu()) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const babId = interaction.values[0];
        const rules = cfg.phase4.moderation.rules.filter((r) => r.bab === babId).slice(0, 25);
        if (!rules.length) {
          await interaction.reply({ content: "❌ Belum ada pasal di Bab ini.", ephemeral: true });
          return;
        }
        const menu = new StringSelectMenuBuilder()
          .setCustomId(`mod_sel_rule:${babId}`)
          .setPlaceholder("Pilih Pasal & Ayat...")
          .addOptions(
            rules.map((r) => ({
              label: r.shortLabel.slice(0, 100),
              description: r.summary.slice(0, 100),
              value: r.code,
            }))
          );
        await interaction.update({
          content: `⚖️ **Langkah 2/3:** Pilih Pasal/Ayat di Bab **${babId}**:`,
          components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu)],
        });
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_sel_rule:",
      async execute(interaction) {
        if (!interaction.isStringSelectMenu()) return;
        const code = interaction.values[0];
        const modal = new ModalBuilder()
          .setCustomId(`mod_modal_act:${code}`)
          .setTitle(`Tindak Member (${code})`.slice(0, 45));
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("target_id")
              .setLabel("Discord User ID Target")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("reason")
              .setLabel("Deskripsi Kejadian / Alasan")
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("points")
              .setLabel("Poin (kosongkan = default pasal)")
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("evidence")
              .setLabel("Link Bukti (opsional)")
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
          )
        );
        await interaction.showModal(modal);
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_sel_staff_rule",
      async execute(interaction) {
        if (!interaction.isStringSelectMenu()) return;
        const code = interaction.values[0];
        const modal = new ModalBuilder()
          .setCustomId(`mod_modal_staff_eval:${code}`)
          .setTitle(`Evaluasi Staff (${code})`.slice(0, 45));
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("staff_id")
              .setLabel("Discord User ID Staff")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("sanction")
              .setLabel("Sanksi yang Diterapkan")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("notes")
              .setLabel("Kronologi & Catatan Evaluasi")
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("evidence")
              .setLabel("Link Bukti (opsional)")
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
          )
        );
        await interaction.showModal(modal);
      },
    },
  ],

  modals: [
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_modal_act:",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const code = interaction.customId.split(":")[1];
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const rule = cfg.phase4.moderation.rules.find((r) => r.code === code);
        if (!rule) {
          await interaction.reply({ content: "❌ Pasal tidak ditemukan.", ephemeral: true });
          return;
        }
        const targetId = interaction.fields.getTextInputValue("target_id").replace(/\D/g, "");
        const reason = interaction.fields.getTextInputValue("reason").trim();
        const pointsRaw = interaction.fields.getTextInputValue("points").trim();
        const evidenceUrl = interaction.fields.getTextInputValue("evidence").trim() || null;
        if (!targetId) {
          await interaction.reply({ content: "❌ User ID target tidak valid.", ephemeral: true });
          return;
        }
        await interaction.deferReply({ ephemeral: true });
        const user = await interaction.client.users.fetch(targetId).catch(() => null);
        const result = await createAndExecuteModCase({
          db: ctx.db,
          guild: interaction.guild,
          guildId: interaction.guild.id,
          targetUserId: targetId,
          targetUsername: user?.username ?? targetId,
          moderatorId: interaction.user.id,
          moderatorName: interaction.user.username,
          rule,
          pointsAdded: pointsRaw ? Number(pointsRaw) : undefined,
          reason,
          evidenceUrl,
        });
        await interaction.editReply({
          content: result.pendingApproval
            ? `🔐 **Case #${result.record.id} menunggu Two-Key Approval** (${result.record.actionLabel}).`
            : `✅ **Case #${result.record.id} tereksekusi!** Target <@${targetId}> → **${result.record.actionLabel}** (+${result.record.pointsAdded} → ${result.record.totalPointsAfter} Poin).`,
        });
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_modal_check",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const targetId = interaction.fields.getTextInputValue("target_id").replace(/\D/g, "");
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const active = ctx.db.p4.getActivePointsForUser(interaction.guild.id, targetId);
        const cases = ctx.db.p4.listCases(interaction.guild.id, { targetUserId: targetId, limit: 8 });
        const lines = cases.length
          ? cases.map((c) => `• **#${c.id}** [${c.status}] \`${c.ruleCode}\` (+${c.pointsAdded}p) — ${c.actionLabel}`)
          : ["✨ Bersih! Belum ada pelanggaran."];
        await interaction.reply({
          content: `🔍 **<@${targetId}>** — Total Poin Aktif: **${active}/${cfg.phase4.moderation.maxPoints}**\n${lines.join("\n")}`,
          ephemeral: true,
        });
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_modal_appeal",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const caseId = Number(interaction.fields.getTextInputValue("case_id").trim());
        const note = interaction.fields.getTextInputValue("note").trim();
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const existing = ctx.db.p4.getCaseById(interaction.guild.id, caseId);
        if (!existing) {
          await interaction.reply({ content: `❌ Case #${caseId} tidak ditemukan.`, ephemeral: true });
          return;
        }
        ctx.db.p4.updateCase(interaction.guild.id, caseId, {
          status: "appealed",
          approverId: interaction.user.id,
          approverName: interaction.user.username,
          appealNote: note,
        });
        try {
          const user = await interaction.client.users.fetch(existing.targetUserId);
          const dm = renderModTemplate(cfg.phase4.moderation.templates.appealApprovedDm, {
            user: `<@${existing.targetUserId}>`,
            pasal: existing.pasalLabel,
            server_name: cfg.brand.serverName || interaction.guild.name,
          });
          await user.send({ content: dm.slice(0, 2000) });
        } catch {
          // ignore
        }
        await interaction.reply({
          content: `🕊️ Banding **Case #${caseId}** disetujui! Poin telah dicabut.`,
          ephemeral: true,
        });
      },
    },
    {
      moduleId: "moderation",
      matchPrefix: true,
      customId: "mod_modal_staff_eval:",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const code = interaction.customId.split(":")[1];
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const staffRule = cfg.phase4.moderation.staffRules.find((r) => r.code === code);
        const staffId = interaction.fields.getTextInputValue("staff_id").replace(/\D/g, "");
        const sanction = interaction.fields.getTextInputValue("sanction").trim();
        const notes = interaction.fields.getTextInputValue("notes").trim();
        const evidenceUrl = interaction.fields.getTextInputValue("evidence").trim() || null;
        const user = await interaction.client.users.fetch(staffId).catch(() => null);
        const evalRec = ctx.db.p4.createStaffEval({
          guildId: interaction.guild.id,
          targetStaffId: staffId,
          targetStaffName: user?.username ?? staffId,
          evaluatorId: interaction.user.id,
          evaluatorName: interaction.user.username,
          ruleCode: code,
          ruleTitle: staffRule?.title ?? code,
          sanction,
          notes,
          evidenceUrl,
        });
        await interaction.reply({
          content: `🛡️ **Evaluasi Staff #${evalRec.id}** tercatat untuk <@${staffId}> (${evalRec.ruleTitle} — ${evalRec.sanction}).`,
          ephemeral: true,
        });
      },
    },
  ],
};
