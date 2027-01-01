import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Events,
  GatewayIntentBits,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  UserSelectMenuBuilder,
  type Guild,
  type GuildMember,
  type TextChannel,
} from "discord.js";
import type { GuildConfig, TicketCategory } from "@merra/shared";
import { defineModule, type BotContext } from "../../core/types.js";
import { buildV2Card } from "../../core/v2-ui.js";
import {
  formatDurationShort,
  getPublicSlugUrl,
  getReadOnlyNotice,
  isWithinHourWindow,
  safeSendMemberDM,
} from "../../core/phase2-helpers.js";

function parseColor(hex: string): number {
  return Number.parseInt(hex.replace("#", ""), 16) || 0x7c83fd;
}

const nudgeCooldowns = new Map<string, number>();

export async function openFrictionlessTicket(opts: {
  guild: Guild;
  member: GuildMember;
  categoryId: string;
  ctx: BotContext;
}): Promise<{ ticketId: string; channelId: string; ticketNumber: number }> {
  const { guild, member, categoryId, ctx } = opts;
  const cfg = ctx.db.getGuildConfig(guild.id, guild.name);
  const tCfg = cfg.phase2.tickets;
  const cat: TicketCategory =
    tCfg.categories.find((c) => c.id === categoryId) ??
    tCfg.categories[0] ?? {
      id: "cat-general",
      name: "Bantuan Umum",
      emoji: "🎫",
      description: "",
      categoryChannelId: "",
      staffRoleIds: [],
      friendlyTip: "",
    };

  const num = ctx.db.p2.nextTicketNumber(guild.id);
  const padded = String(num).padStart(3, "0");
  const prefix = tCfg.statusPrefixes.open || "🟢";
  const channelName = `${prefix}-tiket-${padded}`;

  const permissionOverwrites: Array<{ id: string; allow?: bigint[]; deny?: bigint[] }> = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: member.id,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    },
  ];
  for (const rid of cat.staffRoleIds) {
    if (rid) {
      permissionOverwrites.push({
        id: rid,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.ManageMessages,
        ],
      });
    }
  }

  const ch = (await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: cat.categoryChannelId || undefined,
    permissionOverwrites,
    topic: `Tiket #${padded} · ${cat.name} · Pemilik: ${member.user.tag}`,
  })) as TextChannel;

  const rec = ctx.db.p2.createTicket({
    guildId: guild.id,
    categoryId: cat.id,
    channelId: ch.id,
    ownerId: member.id,
    ownerName: member.displayName,
  });

  // Smart Ticket Concierge info
  const openTickets = ctx.db.p2.listTickets(guild.id, { status: "open" }).length;
  const staffOnline =
    cat.staffRoleIds.length > 0
      ? guild.members.cache.filter(
          (m) =>
            !m.user.bot &&
            cat.staffRoleIds.some((rid) => m.roles.cache.has(rid)) &&
            m.presence?.status &&
            m.presence.status !== "offline"
        ).size
      : 0;

  const offHours =
    tCfg.operatingHours.enabled &&
    !isWithinHourWindow(
      tCfg.operatingHours.startHour,
      tCfg.operatingHours.endHour,
      tCfg.operatingHours.timezone
    );

  const descLines: string[] = [
    `Halo <@${member.id}>! Tiket **#${padded}** (*${cat.emoji} ${cat.name}*) sudah dibuka.`,
    `📊 **Status Antrean:** ${openTickets} tiket aktif${staffOnline > 0 ? ` · ${staffOnline} staff online` : ""}`,
  ];
  if (offHours) {
    descLines.push(
      `\n🌙 ${tCfg.operatingHours.offHoursNotice
        .replace("{start}", String(tCfg.operatingHours.startHour).padStart(2, "0"))
        .replace("{end}", String(tCfg.operatingHours.endHour).padStart(2, "0"))}`
    );
  }
  if (cat.friendlyTip) {
    descLines.push(`\n💡 *${cat.friendlyTip}*`);
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`tickets:claim:${rec.id}`)
      .setLabel("🙋 Tangani (Staff)")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`tickets:invite:${rec.id}`)
      .setLabel("➕ Undang Teman")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`tickets:nudge:${rec.id}`)
      .setLabel("🔔 Colek Staff")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`tickets:dm_transcript:${rec.id}`)
      .setLabel("📄 Transcript DM")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`tickets:close:${rec.id}`)
      .setLabel("🔒 Tutup Tiket")
      .setStyle(ButtonStyle.Danger)
  );

  const staffMentions = cat.staffRoleIds.filter(Boolean).map((id) => `<@&${id}>`).join(" ");
  await ch.send(
    buildV2Card({
      accentColor: cfg.brand.primaryColor,
      eyebrow: `${cfg.brand.serverName} · Helpdesk Tiket`,
      title: `${cat.emoji} Tiket #${padded} — ${cat.name}`,
      description: `<@${member.id}>${staffMentions ? ` ${staffMentions}` : ""}\n\n${descLines.join("\n")}`,
      components: [row],
    })
  );

  ctx.eventsBus.emit(guild.id, "info", "Tickets", `Ticket #${padded} (${cat.name}) opened by ${member.user.tag}`);
  return { ticketId: rec.id, channelId: ch.id, ticketNumber: rec.ticketNumber };
}

export function buildTicketPanelPayload(config: GuildConfig) {
  const cats = config.phase2.tickets.categories;
  const row = new ActionRowBuilder<ButtonBuilder>();
  for (const cat of cats.slice(0, 5)) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`tickets:open:${cat.id}`)
        .setLabel(`${cat.emoji} ${cat.name}`.slice(0, 80))
        .setStyle(ButtonStyle.Primary)
    );
  }
  return buildV2Card({
    accentColor: config.brand.primaryColor,
    eyebrow: `${config.brand.serverName} · Member Helpdesk`,
    title: `🎫 Helpdesk & Pelayanan Member — ${config.brand.serverName}`,
    description:
      "Butuh bantuan? Klik kategori di bawah ini — **tanpa form ribet**, channel tiket langsung terbuka untukmu!",
    components: cats.length > 0 ? [row] : [],
  });
}

let ticketLoop: NodeJS.Timeout | null = null;

export const ticketsModule = defineModule({
  id: "tickets",
  name: "Tickets & Member Helpdesk",
  description: "Frictionless member tickets with Concierge, quick replies, auto-close warning, ratings & web transcripts.",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  onInit(ctx) {
    if (ticketLoop) clearInterval(ticketLoop);
    ticketLoop = setInterval(async () => {
      for (const guild of ctx.client.guilds.cache.values()) {
        const cfg = ctx.db.getGuildConfig(guild.id, guild.name);
        const tCfg = cfg.phase2.tickets;
        if (tCfg.transcriptRetentionDays > 0) {
          ctx.db.p2.purgeExpiredTranscripts(guild.id, tCfg.transcriptRetentionDays);
        }
        if (tCfg.autoCloseHours <= 0) continue;

        const openList = ctx.db.p2.listTickets(guild.id).filter((t) => t.status !== "closed");
        const now = Date.now();
        for (const t of openList) {
          const idleMs = now - Date.parse(t.lastActivityAt);
          const warnAtMs = Math.max(1, tCfg.autoCloseHours - tCfg.autoCloseWarningHours) * 3600_000;
          const closeAtMs = tCfg.autoCloseHours * 3600_000;

          if (idleMs >= closeAtMs) {
            ctx.db.p2.updateTicket(t.id, { status: "closed", closedAt: new Date().toISOString() });
            const ch = await guild.channels.fetch(t.channelId).catch(() => null);
            if (ch && ch.isTextBased() && "send" in ch) {
              await ch.send("🔒 Tiket ditutup otomatis karena tidak ada aktivitas. Terima kasih!").catch(() => {});
              setTimeout(() => void ch.delete().catch(() => {}), 5000);
            }
          } else if (idleMs >= warnAtMs && !t.warnedInactivityAt) {
            ctx.db.p2.updateTicket(t.id, { warnedInactivityAt: new Date().toISOString() });
            const ch = await guild.channels.fetch(t.channelId).catch(() => null);
            if (ch && ch.isTextBased() && "send" in ch) {
              const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder()
                  .setCustomId(`tickets:extend:${t.id}`)
                  .setLabel("✋ Masih Butuh Bantuan (Perpanjang)")
                  .setStyle(ButtonStyle.Success)
              );
              await ch
                .send({
                  content: `⏳ Halo <@${t.ownerId}>, tiket ini akan ditutup otomatis dalam **${tCfg.autoCloseWarningHours} jam** jika tidak ada balasan.`,
                  components: [row],
                })
                .catch(() => {});
            }
          }
        }
      }
    }, 5 * 60_000);
  },
  onShutdown() {
    if (ticketLoop) clearInterval(ticketLoop);
  },
  events: [
    {
      name: Events.MessageCreate,
      moduleId: "tickets",
      async execute(ctx, message) {
        if (message.author.bot || !message.guild) return;
        const ticket = ctx.db.p2.getTicketByChannel(message.channelId);
        if (!ticket || ticket.status === "closed") return;

        const isStaff = Boolean(message.member?.permissions.has(PermissionFlagsBits.ManageMessages));
        ctx.db.p2.addTicketMessage({
          ticketId: ticket.id,
          guildId: message.guild.id,
          authorId: message.author.id,
          authorName: message.member?.displayName || message.author.username,
          authorAvatar: message.author.displayAvatarURL({ extension: "png", size: 64 }),
          isStaff,
          content: message.content || "",
          attachments: Array.from(message.attachments.values()).map((a) => String((a as { url?: string }).url ?? "")).filter(Boolean),
        });
      },
    },
  ],
  commands: [
    {
      moduleId: "tickets",
      data: new SlashCommandBuilder()
        .setName("ticket")
        .setDescription("Kelola panel & label tiket helpdesk.")
        .addSubcommand((sub) =>
          sub.setName("panel").setDescription("Pasang panel Helpdesk Tiket (tanpa form ribet) di channel ini.")
        )
        .addSubcommand((sub) =>
          sub
            .setName("label")
            .setDescription("Tambah/lepas label singkat pada tiket ini (Staff).")
            .addStringOption((o) => o.setName("tag").setDescription("Nama label").setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.channel) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const sub = interaction.options.getSubcommand();

        if (sub === "panel") {
          if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
            await interaction.reply({ content: cfg.copywriting.noPermission, flags: MessageFlags.Ephemeral });
            return;
          }
          if ("send" in interaction.channel) {
            await interaction.channel.send(buildTicketPanelPayload(cfg));
            await interaction.reply({ content: "✅ Panel Helpdesk Tiket berhasil dipasang!", flags: MessageFlags.Ephemeral });
          }
          return;
        }

        if (sub === "label") {
          if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
            await interaction.reply({ content: cfg.copywriting.noPermission, flags: MessageFlags.Ephemeral });
            return;
          }
          const ticket = ctx.db.p2.getTicketByChannel(interaction.channelId);
          if (!ticket) {
            await interaction.reply({ content: "Perintah ini hanya bisa dipakai di dalam channel tiket.", flags: MessageFlags.Ephemeral });
            return;
          }
          const tag = interaction.options.getString("tag", true).trim().slice(0, 32);
          const has = ticket.labels.includes(tag);
          const nextLabels = has ? ticket.labels.filter((l) => l !== tag) : [...ticket.labels, tag].slice(0, 5);
          ctx.db.p2.updateTicket(ticket.id, { labels: nextLabels });
          await interaction.reply({
            content: `🏷️ Label tiket diperbarui: **${nextLabels.join(", ") || "Kosong"}**`,
            flags: MessageFlags.Ephemeral,
          });
        }
      },
    },
    {
      moduleId: "tickets",
      data: new SlashCommandBuilder()
        .setName("jawab")
        .setDescription("Kirim balasan cepat (Quick Reply) di dalam tiket (Staff).")
        .addStringOption((o) =>
          o.setName("preset").setDescription("Pilih preset jawaban cepat").setRequired(true).setAutocomplete(true)
        ),
      async autocomplete(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const focused = interaction.options.getFocused().toLowerCase();
        const matches = cfg.phase2.tickets.quickReplies
          .filter((q) => q.key.toLowerCase().includes(focused) || q.title.toLowerCase().includes(focused))
          .slice(0, 25);
        await interaction.respond(matches.map((q) => ({ name: `${q.key} — ${q.title}`.slice(0, 100), value: q.id })));
      },
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
          await interaction.reply({ content: cfg.copywriting.noPermission, flags: MessageFlags.Ephemeral });
          return;
        }
        const val = interaction.options.getString("preset", true);
        const qr = cfg.phase2.tickets.quickReplies.find((q) => q.id === val || q.key === val);
        if (!qr) {
          await interaction.reply({ content: "Preset balasan cepat tidak ditemukan.", flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.reply({ content: qr.content });
      },
    },
  ],
  selectMenus: [
    {
      customId: "tickets:invite_pick:",
      matchPrefix: true,
      moduleId: "tickets",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.isUserSelectMenu()) return;
        const ticketId = interaction.customId.slice("tickets:invite_pick:".length);
        const ticket = ctx.db.p2.getTicket(ticketId);
        if (!ticket) return;
        const ch = (await interaction.guild.channels.fetch(ticket.channelId).catch(() => null)) as TextChannel | null;
        if (!ch) return;
        for (const uid of interaction.values) {
          await ch.permissionOverwrites.edit(uid, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }).catch(() => {});
        }
        await interaction.reply({
          content: `➕ Berhasil mengundang ${interaction.values.map((id) => `<@${id}>`).join(", ")} ke tiket ini!`,
        });
      },
    },
  ],
  buttons: [
    {
      customId: "tickets:open:",
      matchPrefix: true,
      moduleId: "tickets",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const readOnly = getReadOnlyNotice(cfg, "tickets");
        if (readOnly) {
          await interaction.reply({ content: `⏸️ ${readOnly}`, flags: MessageFlags.Ephemeral });
          return;
        }
        const catId = interaction.customId.slice("tickets:open:".length);
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const res = await openFrictionlessTicket({ guild: interaction.guild, member, categoryId: catId, ctx });
        await interaction.editReply(`🎫 Tiket **#${String(res.ticketNumber).padStart(3, "0")}** sudah dibuka di <#${res.channelId}>!`);
      },
    },
    {
      customId: "tickets:claim:",
      matchPrefix: true,
      moduleId: "tickets",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const ticketId = interaction.customId.slice("tickets:claim:".length);
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
          await interaction.reply({ content: cfg.copywriting.noPermission, flags: MessageFlags.Ephemeral });
          return;
        }
        const ticket = ctx.db.p2.updateTicket(ticketId, {
          status: "claimed",
          claimedById: interaction.user.id,
          claimedByName: interaction.user.username,
        });
        if (!ticket) return;
        const ch = (await interaction.guild.channels.fetch(ticket.channelId).catch(() => null)) as TextChannel | null;
        const padded = String(ticket.ticketNumber).padStart(3, "0");
        const prefix = cfg.phase2.tickets.statusPrefixes.claimed || "🟡";
        if (ch) await ch.setName(`${prefix}-tiket-${padded}`).catch(() => {});
        await interaction.reply(`🙋 Tiket ini sekarang ditangani oleh <@${interaction.user.id}>!`);
      },
    },
    {
      customId: "tickets:invite:",
      matchPrefix: true,
      moduleId: "tickets",
      async execute(interaction) {
        const ticketId = interaction.customId.slice("tickets:invite:".length);
        const row = new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
          new UserSelectMenuBuilder()
            .setCustomId(`tickets:invite_pick:${ticketId}`)
            .setPlaceholder("Pilih teman untuk diundang ke tiket...")
            .setMaxValues(3)
        );
        await interaction.reply({
          content: "Pilih teman yang ingin kamu undang ke tiket ini:",
          components: [row],
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    {
      customId: "tickets:nudge:",
      matchPrefix: true,
      moduleId: "tickets",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const ticketId = interaction.customId.slice("tickets:nudge:".length);
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const cdMs = cfg.phase2.tickets.nudgeStaffCooldownMinutes * 60_000;
        const last = nudgeCooldowns.get(ticketId) ?? 0;
        if (Date.now() - last < cdMs) {
          const leftMin = Math.ceil((cdMs - (Date.now() - last)) / 60_000);
          await interaction.reply({
            content: `⏳ Kamu baru saja mencolek staff — coba lagi dalam **${leftMin} menit** ya!`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        nudgeCooldowns.set(ticketId, Date.now());
        await interaction.reply(`🔔 <@${interaction.user.id}> mengirim pengingat lembut kepada tim staff untuk tiket ini.`);
      },
    },
    {
      customId: "tickets:dm_transcript:",
      matchPrefix: true,
      moduleId: "tickets",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const ticketId = interaction.customId.slice("tickets:dm_transcript:".length);
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const ticket = ctx.db.p2.getTicket(ticketId);
        if (!ticket) return;
        const url = `${getPublicSlugUrl(ctx.env.publicUrl, cfg)}/transcript/${ticket.id}`;
        const status = await safeSendMemberDM({
          ctx,
          guildId: interaction.guild.id,
          userId: interaction.user.id,
          prefKey: "dmTranscript",
          title: `📄 Transcript Tiket #${String(ticket.ticketNumber).padStart(3, "0")}`,
          content: `Kamu dapat membaca & mengunduh transkrip tiketmu di sini: ${url}`,
        });
        await interaction.reply({
          content:
            status === "dm"
              ? "✅ Link transkrip berhasil dikirim ke DM kamu!"
              : "📥 DM kamu tertutup/nonaktif — link transkrip sudah disimpan di **Member Portal** agar tetap bisa kamu buka.",
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    {
      customId: "tickets:extend:",
      matchPrefix: true,
      moduleId: "tickets",
      async execute(interaction, ctx) {
        const ticketId = interaction.customId.slice("tickets:extend:".length);
        ctx.db.p2.updateTicket(ticketId, {
          lastActivityAt: new Date().toISOString(),
          warnedInactivityAt: null,
        });
        await interaction.reply("✋ Timer auto-close berhasil di-reset! Silakan lanjutkan percakapanmu.");
      },
    },
    {
      customId: "tickets:close:",
      matchPrefix: true,
      moduleId: "tickets",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const ticketId = interaction.customId.slice("tickets:close:".length);
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const ticket = ctx.db.p2.getTicket(ticketId);
        if (!ticket || ticket.status === "closed") {
          await interaction.reply({ content: "Tiket ini sudah ditutup.", flags: MessageFlags.Ephemeral });
          return;
        }
        const now = new Date().toISOString();
        ctx.db.p2.updateTicket(ticketId, { status: "closed", closedAt: now });

        // Auto-link Staff KPI: credit the claiming staff (or closing staff if not the ticket owner)
        try {
          const handlerId = ticket.claimedById || (interaction.user.id !== ticket.ownerId ? interaction.user.id : null);
          const handlerName = ticket.claimedByName || interaction.user.username;
          if (handlerId) {
            ctx.db.p4ops.upsertStaffProfile({
              guildId: interaction.guild.id,
              userId: handlerId,
              username: handlerName,
              lastActiveAt: now,
            });
            ctx.db.p4ops.bumpStaffDaily(interaction.guild.id, handlerId, { present: true, ticketsHandled: 1 });
          }
        } catch {
          // non-fatal KPI link
        }

        const duration = formatDurationShort(Date.parse(now) - Date.parse(ticket.createdAt));
        const cat = cfg.phase2.tickets.categories.find((c) => c.id === ticket.categoryId);
        const transcriptUrl = `${getPublicSlugUrl(ctx.env.publicUrl, cfg)}/transcript/${ticket.id}`;

        const rateRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
          [1, 2, 3, 4, 5].map((stars) =>
            new ButtonBuilder()
              .setCustomId(`tickets:rate:${ticket.id}:${stars}`)
              .setLabel(`${"⭐".repeat(stars)}`)
              .setStyle(stars === 5 ? ButtonStyle.Success : ButtonStyle.Secondary)
          )
        );

        await safeSendMemberDM({
          ctx,
          guildId: interaction.guild.id,
          userId: ticket.ownerId,
          prefKey: "dmTranscript",
          title: `Ringkasan Tiket #${String(ticket.ticketNumber).padStart(3, "0")}`,
          content: `Tiketmu sudah selesai (${duration}). Transcript: ${transcriptUrl}`,
          payload: buildV2Card({
            accentColor: cfg.brand.secondaryColor,
            eyebrow: "Tiket Ditutup · Rating Pelayanan",
            title: `📋 Ringkasan Tiket #${String(ticket.ticketNumber).padStart(3, "0")}`,
            description:
              `• **Kategori:** ${cat?.name ?? ticket.categoryId}\n` +
              `• **Ditangani oleh:** ${ticket.claimedByName ?? "Tim Staff"}\n` +
              `• **Durasi:** ${duration}\n` +
              `• **Transcript Web:** ${transcriptUrl}\n\n` +
              `Bagaimana pelayanan kami hari ini? Klik bintang di bawah ini!`,
            components: [rateRow],
          }),
        });

        await interaction.reply({
          content: "🔒 Tiket ditutup! Ringkasan & link transcript dikirim ke member. Channel akan dihapus dalam 5 detik...",
        });
        const ch = await interaction.guild.channels.fetch(ticket.channelId).catch(() => null);
        if (ch) setTimeout(() => void ch.delete().catch(() => {}), 5000);
      },
    },
    {
      customId: "tickets:rate:",
      matchPrefix: true,
      moduleId: "tickets",
      async execute(interaction, ctx) {
        const [, , ticketId, starsStr] = interaction.customId.split(":");
        const stars = Math.max(1, Math.min(5, Number(starsStr) || 5));
        const ticket = ctx.db.p2.updateTicket(ticketId, { rating: stars });
        if (!ticket) {
          await interaction.reply({ content: "Tiket tidak ditemukan.", flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.reply({
          content: `💛 Terima kasih sudah memberi rating **${stars} ⭐** untuk pelayanan kami!`,
          flags: MessageFlags.Ephemeral,
        });

        // 5-star automatic appreciation to the staff member who handled the ticket
        if (stars === 5 && ticket.claimedById) {
          const staffUser = await ctx.client.users.fetch(ticket.claimedById).catch(() => null);
          if (staffUser) {
            await staffUser
              .send(
                `🌟 **Apresiasi Pelayanan 5 ⭐!**\nMember **${ticket.ownerName}** sangat puas dengan bantuanmu di Tiket **#${String(
                  ticket.ticketNumber
                ).padStart(3, "0")}**. Kerjamu keren banget!`
              )
              .catch(() => {});
          }
        }
      },
    },
  ],
});
