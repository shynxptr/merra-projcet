import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type GuildMember,
  type TextBasedChannel,
} from "discord.js";
import { renderModTemplate, type GuildConfig } from "@merra/shared";
import type { MerraModule } from "../../core/types.js";
import type { OprecApplicationRecord } from "../../core/phase4-ops-db.js";
import { buildV2Card, buildV2Update } from "../../core/v2-ui.js";

function isReviewer(member: GuildMember, cfg: GuildConfig): boolean {
  if (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild)
  ) {
    return true;
  }
  return member.roles.cache.some((r) => cfg.phase4.recruitment.reviewerRoleIds.includes(r.id));
}

export function buildOprecPanelPayload(cfg: GuildConfig) {
  const rc = cfg.phase4.recruitment;
  const serverName = cfg.brand.serverName || "Server";
  const openDivs = rc.divisions.filter((d) => d.isOpen);

  const divLines = rc.divisions.map((d) => {
    const badge = d.isOpen ? "🟢 **DIBUKA**" : "🔴 **DITUTUP**";
    const reqs: string[] = [];
    if (d.minAccountAgeDays > 0) reqs.push(`Umur akun ≥ ${d.minAccountAgeDays}h`);
    if (d.minServerLevel > 0) reqs.push(`Level ≥ ${d.minServerLevel}`);
    return `${d.emoji} **${d.name}** — ${badge}${reqs.length ? ` *(${reqs.join(" · ")})*` : ""}\n${d.description}`;
  });

  const components: ActionRowBuilder<any>[] = [];
  if (openDivs.length > 0) {
    components.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId("oprec_select_div")
          .setPlaceholder("Pilih divisi yang ingin dilamar...")
          .addOptions(
            openDivs.slice(0, 25).map((d) => ({
              label: `${d.emoji} ${d.name}`.slice(0, 100),
              description: (d.description || "Klik untuk membuka formulir lamaran").slice(0, 100),
              value: d.id,
            }))
          )
      )
    );
  }

  return buildV2Card({
    accentColor: cfg.brand.primaryColor || 0x7c83fd,
    eyebrow: `${serverName} · Open Recruitment`,
    title: renderModTemplate(rc.panelTitle, { server_name: serverName }),
    description: `${renderModTemplate(rc.panelDescription, { server_name: serverName })}\n\n${divLines.join("\n\n")}`,
    components,
    footer: openDivs.length
      ? `${openDivs.length} divisi sedang dibuka · Masa Trial ${rc.trialDays} hari`
      : "Saat ini belum ada divisi yang dibuka.",
  });
}

export function buildOprecReviewCard(
  cfg: GuildConfig,
  app: OprecApplicationRecord,
  forUpdate = false
) {
  const statusColor =
    app.status === "accepted"
      ? 0x10b981
      : app.status === "rejected"
        ? 0xef4444
        : app.status === "interview"
          ? 0x38bdf8
          : app.status === "waitlist"
            ? 0xf59e0b
            : 0x7c83fd;

  const rowVote = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`oprec_vote:up:${app.id}`)
      .setLabel(`Setuju (${app.votesUp.length})`)
      .setEmoji("👍")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`oprec_vote:down:${app.id}`)
      .setLabel(`Tolak (${app.votesDown.length})`)
      .setEmoji("👎")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`oprec_interview:${app.id}`)
      .setLabel("Undang Wawancara")
      .setEmoji("📅")
      .setStyle(ButtonStyle.Primary)
  );

  const rowDecision = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`oprec_accept:${app.id}`)
      .setLabel("Terima & Onboarding")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`oprec_waitlist:${app.id}`)
      .setLabel("Waitlist")
      .setEmoji("📌")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`oprec_reject:${app.id}`)
      .setLabel("Tolak Lamaran")
      .setEmoji("✖️")
      .setStyle(ButtonStyle.Danger)
  );

  const opts = {
    accentColor: statusColor,
    eyebrow: `Oprec #${app.id} · Status: ${app.status.toUpperCase()}`,
    title: `${app.applicantName} → ${app.divisionName}`,
    thumbnailUrl: app.avatarUrl || undefined,
    description: `Pelamar: <@${app.applicantId}> · Divisi: **${app.divisionName}**`,
    fields: app.answers.map((a, i) => ({
      name: `Q${i + 1}: ${a.question}`,
      value: a.answer.slice(0, 900) || "—",
    })),
    components: app.status === "accepted" || app.status === "rejected" ? [] : [rowVote, rowDecision],
    footer: `${cfg.brand.serverName} · Voting & Review Pelamar`,
  };

  return forUpdate ? buildV2Update(opts) : buildV2Card(opts);
}

export const recruitmentModule: MerraModule = {
  id: "recruitment",
  name: "Open Recruitment",
  description:
    "Dynamic divisions, custom application forms, voting review panel, auto interview room & auto trial onboarding.",

  commands: [
    {
      moduleId: "recruitment",
      data: new SlashCommandBuilder()
        .setName("oprec-panel")
        .setDescription("🌟 Kirim Panel Open Recruitment Staff modern (Components V2)"),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isReviewer(interaction.member as GuildMember, cfg)) {
          await interaction.reply({ content: "❌ Khusus Admin/Reviewer Oprec.", ephemeral: true });
          return;
        }
        await interaction.reply(buildOprecPanelPayload(cfg));
      },
    },
  ],

  selectMenus: [
    {
      moduleId: "recruitment",
      customId: "oprec_select_div",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.isStringSelectMenu()) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const div = cfg.phase4.recruitment.divisions.find((d) => d.id === interaction.values[0]);
        if (!div || !div.isOpen) {
          await interaction.reply({ content: "❌ Divisi ini sedang ditutup.", ephemeral: true });
          return;
        }

        // Requirement checks: account age & server level
        const accountAgeDays = Math.floor(
          (Date.now() - interaction.user.createdTimestamp) / 86_400_000
        );
        if (div.minAccountAgeDays > 0 && accountAgeDays < div.minAccountAgeDays) {
          await interaction.reply({
            content: `❌ Syarat umur akun Discord untuk **${div.name}** minimal **${div.minAccountAgeDays} hari** (akunmu saat ini ${accountAgeDays} hari).`,
            ephemeral: true,
          });
          return;
        }
        if (div.minServerLevel > 0) {
          const lvl = ctx.db.p3.getLevelUser(interaction.guild.id, interaction.user.id).overallLevel;
          if (lvl < div.minServerLevel) {
            await interaction.reply({
              content: `❌ Syarat level server untuk **${div.name}** minimal **Level ${div.minServerLevel}** (levelmu saat ini ${lvl}).`,
              ephemeral: true,
            });
            return;
          }
        }

        const modal = new ModalBuilder()
          .setCustomId(`oprec_modal:${div.id}`)
          .setTitle(`Lamaran ${div.name}`.slice(0, 45));
        div.questions.slice(0, 5).forEach((q, idx) => {
          modal.addComponents(
            new ActionRowBuilder<TextInputBuilder>().addComponents(
              new TextInputBuilder()
                .setCustomId(`q_${idx}`)
                .setLabel(q.slice(0, 45))
                .setPlaceholder(q.slice(0, 100))
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(true)
                .setMaxLength(800)
            )
          );
        });
        await interaction.showModal(modal);
      },
    },
  ],

  modals: [
    {
      moduleId: "recruitment",
      matchPrefix: true,
      customId: "oprec_modal:",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const divId = interaction.customId.split(":")[1];
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const div = cfg.phase4.recruitment.divisions.find((d) => d.id === divId);
        if (!div) {
          await interaction.reply({ content: "❌ Divisi tidak ditemukan.", ephemeral: true });
          return;
        }
        const answers = div.questions.slice(0, 5).map((q, idx) => ({
          question: q,
          answer: interaction.fields.getTextInputValue(`q_${idx}`).trim(),
        }));
        const app = ctx.db.p4ops.createOprecApplication({
          guildId: interaction.guild.id,
          applicantId: interaction.user.id,
          applicantName: interaction.user.username,
          avatarUrl: interaction.user.displayAvatarURL({ extension: "png", size: 256 }),
          divisionId: div.id,
          divisionName: div.name,
          answers,
        });

        const reviewChId = cfg.phase4.recruitment.reviewChannelId;
        if (reviewChId) {
          const ch = await interaction.guild.channels.fetch(reviewChId).catch(() => null);
          if (ch && ch.isTextBased() && "send" in ch) {
            const sent = await (ch as TextBasedChannel & { send: Function })
              .send(buildOprecReviewCard(cfg, app, false))
              .catch(() => null);
            if (sent?.id) {
              ctx.db.p4ops.updateOprecApplication(interaction.guild.id, app.id, {
                reviewMessageId: sent.id,
              });
            }
          }
        }

        await interaction.reply(
          buildV2Card({
            accentColor: 0x10b981,
            eyebrow: "Lamaran Terkirim",
            title: `✅ Lamaran #${app.id} — ${div.name}`,
            description:
              "Terima kasih sudah mendaftar! Tim Reviewer akan meninjau lamaranmu dan mengabarimu melalui DM.",
            ephemeral: true,
          })
        );
      },
    },
  ],

  buttons: [
    {
      moduleId: "recruitment",
      matchPrefix: true,
      customId: "oprec_vote:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isReviewer(interaction.member as GuildMember, cfg)) {
          await interaction.reply({ content: "❌ Khusus Reviewer Oprec.", ephemeral: true });
          return;
        }
        const [, dir, idStr] = interaction.customId.split(":");
        const app = ctx.db.p4ops.voteOprec(
          interaction.guild.id,
          Number(idStr),
          interaction.user.id,
          dir === "up" ? "up" : "down"
        );
        if (!app) return;
        await interaction.update(buildOprecReviewCard(cfg, app, true) as any);
      },
    },
    {
      moduleId: "recruitment",
      matchPrefix: true,
      customId: "oprec_interview:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isReviewer(interaction.member as GuildMember, cfg)) {
          await interaction.reply({ content: "❌ Khusus Reviewer Oprec.", ephemeral: true });
          return;
        }
        const appId = Number(interaction.customId.split(":")[1]);
        const app = ctx.db.p4ops.getOprecApplication(interaction.guild.id, appId);
        if (!app) return;

        await interaction.deferReply({ ephemeral: true });
        const overwrites = [
          { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: app.applicantId,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages],
          },
          ...cfg.phase4.recruitment.reviewerRoleIds.map((rid) => ({
            id: rid,
            allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages],
          })),
        ];

        const ch = await interaction.guild.channels
          .create({
            name: `wawancara-${app.applicantName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 14) || app.id}`,
            type: ChannelType.GuildText,
            parent: cfg.phase4.recruitment.interviewCategoryId || undefined,
            permissionOverwrites: overwrites,
          })
          .catch(() => null);

        if (!ch) {
          await interaction.editReply({ content: "❌ Gagal membuat channel wawancara. Cek izin Manage Channels bot." });
          return;
        }

        const updated = ctx.db.p4ops.updateOprecApplication(interaction.guild.id, app.id, {
          status: "interview",
          interviewChannelId: ch.id,
        })!;

        await ch.send(
          buildV2Card({
            accentColor: 0x38bdf8,
            eyebrow: `${cfg.brand.serverName} · Ruang Wawancara #${app.id}`,
            title: `📅 Selamat Datang di Wawancara, ${app.applicantName}!`,
            description: `Halo <@${app.applicantId}>, selamat! Kamu diundang ke tahap wawancara untuk divisi **${app.divisionName}**. Tim Reviewer akan segera menyapamu di sini.`,
            components: [
              new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder()
                  .setCustomId(`oprec_accept:${app.id}`)
                  .setLabel("Terima & Onboarding")
                  .setEmoji("✅")
                  .setStyle(ButtonStyle.Success),
                new ButtonBuilder()
                  .setCustomId(`oprec_reject:${app.id}`)
                  .setLabel("Tolak")
                  .setEmoji("✖️")
                  .setStyle(ButtonStyle.Danger)
              ),
            ],
          })
        );

        await interaction.message.edit(buildOprecReviewCard(cfg, updated, true) as any).catch(() => {});
        await interaction.editReply({ content: `📅 Ruang wawancara privat dibuat: <#${ch.id}>!` });
      },
    },
    {
      moduleId: "recruitment",
      matchPrefix: true,
      customId: "oprec_accept:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isReviewer(interaction.member as GuildMember, cfg)) {
          await interaction.reply({ content: "❌ Khusus Reviewer Oprec.", ephemeral: true });
          return;
        }
        const appId = Number(interaction.customId.split(":")[1]);
        const app = ctx.db.p4ops.getOprecApplication(interaction.guild.id, appId);
        if (!app) return;
        await interaction.deferReply({ ephemeral: true });

        const updated = ctx.db.p4ops.updateOprecApplication(interaction.guild.id, app.id, {
          status: "accepted",
        })!;

        // Auto-Onboarding: assign division role + trial role + start trial countdown in Staff Tracker
        const rc = cfg.phase4.recruitment;
        const div = rc.divisions.find((d) => d.id === app.divisionId);
        const applicantMember = await interaction.guild.members.fetch(app.applicantId).catch(() => null);
        if (applicantMember) {
          if (div?.roleId) await applicantMember.roles.add(div.roleId).catch(() => {});
          if (rc.trialRoleId) await applicantMember.roles.add(rc.trialRoleId).catch(() => {});
        }
        const trialEndsAt = new Date(Date.now() + rc.trialDays * 86_400_000).toISOString();
        ctx.db.p4ops.upsertStaffProfile({
          guildId: interaction.guild.id,
          userId: app.applicantId,
          username: app.applicantName,
          division: app.divisionName,
          isTrial: true,
          trialEndsAt,
        });

        try {
          const u = await interaction.client.users.fetch(app.applicantId);
          const dm = renderModTemplate(rc.dmAcceptedTemplate, {
            user: `<@${app.applicantId}>`,
            division: app.divisionName,
            server_name: cfg.brand.serverName || interaction.guild.name,
            trial_days: rc.trialDays,
          });
          await u.send({ content: dm.slice(0, 2000) });
        } catch {
          // ignore DM closed
        }

        await interaction.message.edit(buildOprecReviewCard(cfg, updated, true) as any).catch(() => {});
        await interaction.editReply({
          content: `✅ **${app.applicantName}** resmi diterima ke **${app.divisionName}**! Role Trial + tracking masa percobaan ${rc.trialDays} hari otomatis aktif.`,
        });
      },
    },
    {
      moduleId: "recruitment",
      matchPrefix: true,
      customId: "oprec_waitlist:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isReviewer(interaction.member as GuildMember, cfg)) return;
        const appId = Number(interaction.customId.split(":")[1]);
        const updated = ctx.db.p4ops.updateOprecApplication(interaction.guild.id, appId, {
          status: "waitlist",
        });
        if (!updated) return;
        await interaction.update(buildOprecReviewCard(cfg, updated, true) as any);
      },
    },
    {
      moduleId: "recruitment",
      matchPrefix: true,
      customId: "oprec_reject:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isReviewer(interaction.member as GuildMember, cfg)) return;
        const appId = Number(interaction.customId.split(":")[1]);
        const app = ctx.db.p4ops.updateOprecApplication(interaction.guild.id, appId, {
          status: "rejected",
        });
        if (!app) return;
        try {
          const u = await interaction.client.users.fetch(app.applicantId);
          const dm = renderModTemplate(cfg.phase4.recruitment.dmRejectedTemplate, {
            user: `<@${app.applicantId}>`,
            division: app.divisionName,
            server_name: cfg.brand.serverName || interaction.guild.name,
          });
          await u.send({ content: dm.slice(0, 2000) });
        } catch {
          // ignore
        }
        await interaction.update(buildOprecReviewCard(cfg, app, true) as any);
      },
    },
  ],
};
