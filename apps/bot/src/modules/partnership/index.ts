import crypto from "node:crypto";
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
import { renderModTemplate, type GuildConfig } from "@merra/shared";
import type { BotContext, MerraModule } from "../../core/types.js";
import type { PartnerRecord } from "../../core/phase4-ops-db.js";
import { buildV2Card, buildV2Update } from "../../core/v2-ui.js";

function isHumas(member: GuildMember, cfg: GuildConfig): boolean {
  if (
    member.permissions.has(PermissionFlagsBits.Administrator) ||
    member.permissions.has(PermissionFlagsBits.ManageGuild)
  ) {
    return true;
  }
  return member.roles.cache.some((r) => cfg.phase4.partnership.humasRoleIds.includes(r.id));
}

export function buildPartnerHubPayload(cfg: GuildConfig) {
  const serverName = cfg.brand.serverName || "Server";
  const pCfg = cfg.phase4.partnership;

  const sections = [
    {
      text: "**🤝 Ajukan Partnership Server**\nIngin menjalin kerja sama atau kolaborasi komunitas? Isi form singkat — tim Humas kami akan segera meninjau!",
      button: new ButtonBuilder()
        .setCustomId("part_apply_open")
        .setLabel("Ajukan Partner")
        .setEmoji("🤝")
        .setStyle(ButtonStyle.Primary),
    },
  ];

  if (pCfg.anonAspirationEnabled) {
    sections.push({
      text: "**📮 Kotak Aspirasi & Anon Chat (2-Arah)**\nKirim saran, kritik, atau laporan sensitif ke tim Humas secara **100% anonim**. Balasan Humas akan diteruskan otomatis ke DM kamu!",
      button: new ButtonBuilder()
        .setCustomId("part_anon_open")
        .setLabel("Kirim Anonim")
        .setEmoji("📮")
        .setStyle(ButtonStyle.Secondary),
    });
  }

  return buildV2Card({
    accentColor: cfg.brand.primaryColor || 0x34d399,
    eyebrow: `${serverName} · Humas & Relasi Komunitas`,
    title: "🤝 Pusat Partnership & Aspirasi Member",
    description:
      "Layanan resmi tim **Humas & Partnership**. Pilih layanan di bawah ini — semua tercatat rapi & transparan.",
    sections,
    footer: renderModTemplate(pCfg.partnerPostFooter, { server_name: serverName }),
  });
}

export function buildPartnerPublicPost(cfg: GuildConfig, p: PartnerRecord) {
  const serverName = cfg.brand.serverName || "Server";
  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  if (p.inviteLink && /^https?:\/\//i.test(p.inviteLink)) {
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel(`Gabung ${p.serverName}`.slice(0, 80))
          .setEmoji("🚀")
          .setStyle(ButtonStyle.Link)
          .setURL(p.inviteLink)
      )
    );
  }
  return buildV2Card({
    accentColor: cfg.brand.secondaryColor || 0x34d399,
    eyebrow: `${serverName} · Official Partner`,
    title: `🤝 ${p.serverName}`,
    description:
      (p.adText || `Kunjungi komunitas partner resmi kami **${p.serverName}**!`) +
      `\n\n• **PIC:** <@${p.picUserId}> (\`${p.picUsername}\`)` +
      (p.tags.length ? `\n• **Kategori:** ${p.tags.map((t) => `\`${t}\``).join(" ")}` : ""),
    components,
    footer: renderModTemplate(cfg.phase4.partnership.partnerPostFooter, { server_name: serverName }),
  });
}

export const partnershipModule: MerraModule = {
  id: "partnership",
  name: "Partnership CRM & Humas Anon",
  description:
    "Partner CRM, Request & Auto-Post, Anti Hit-and-Run PIC watcher, Invite check, Broadcast & 2-Way Anon Aspirations.",

  async onInit(ctx: BotContext) {
    // Anti Hit-and-Run Watcher: alert Humas if an active Partner PIC leaves the server
    ctx.client.on(Events.GuildMemberRemove, async (member) => {
      const cfg = ctx.db.getGuildConfig(member.guild.id);
      const pCfg = cfg.phase4.partnership;
      if (!cfg.modules.partnership?.enabled || !pCfg.antiHitAndRunAlert) return;

      const activePartners = ctx.db.p4ops
        .listPartners(member.guild.id, "active")
        .filter((p) => p.picUserId === member.id);
      if (activePartners.length === 0) return;

      const alertChId = pCfg.reviewChannelId || pCfg.partnerChannelId;
      if (!alertChId) return;
      const ch = await member.guild.channels.fetch(alertChId).catch(() => null);
      if (!ch || !ch.isTextBased() || !("send" in ch)) return;

      for (const p of activePartners) {
        await (ch as TextBasedChannel & { send: Function })
          .send(
            buildV2Card({
              accentColor: 0xf59e0b,
              eyebrow: "Anti Hit-and-Run Alert · Humas",
              title: `⚠️ PIC Partner Keluar Server — ${p.serverName}`,
              description:
                `PIC utama **${p.picUsername}** (<@${p.picUserId}>) baru saja keluar dari server!\n` +
                `• **Partner ID:** \`#${p.id}\`\n` +
                `• **Backup PIC:** ${p.backupPicName || "Tidak ada"}\n` +
                `Silakan cek status partner di Admin Studio.`,
            })
          )
          .catch(() => {});
      }
    });
  },

  commands: [
    {
      moduleId: "partnership",
      data: new SlashCommandBuilder()
        .setName("partner-panel")
        .setDescription("🤝 Kirim Panel Request Partnership & Kotak Aspirasi Anonim (Components V2)"),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isHumas(interaction.member as GuildMember, cfg)) {
          await interaction.reply({ content: "❌ Khusus Admin/Humas.", ephemeral: true });
          return;
        }
        await interaction.reply(buildPartnerHubPayload(cfg));
      },
    },
    {
      moduleId: "partnership",
      data: new SlashCommandBuilder()
        .setName("aspirasi")
        .setDescription("📮 Kirim aspirasi / pesan 2-arah secara 100% anonim ke tim Humas"),
      async execute(interaction) {
        const modal = new ModalBuilder()
          .setCustomId("part_modal_anon")
          .setTitle("Kotak Aspirasi & Anon Chat (100% Anonim)");
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("category")
              .setLabel("Kategori (Saran / Laporan / Curhat)")
              .setStyle(TextInputStyle.Short)
              .setValue("Aspirasi")
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("message")
              .setLabel("Tulis pesanmu (identitasmu 100% dirahasiakan)")
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1200)
          )
        );
        await interaction.showModal(modal);
      },
    },
  ],

  buttons: [
    {
      moduleId: "partnership",
      customId: "part_apply_open",
      async execute(interaction) {
        const modal = new ModalBuilder()
          .setCustomId("part_modal_apply")
          .setTitle("Ajukan Partnership Server");
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("server_name")
              .setLabel("Nama Server Kamu")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("invite_link")
              .setLabel("Link Invite Permanen (https://discord.gg/...)")
              .setStyle(TextInputStyle.Short)
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("tags")
              .setLabel("Kategori / Tag (misal: Gaming, Komunitas)")
              .setStyle(TextInputStyle.Short)
              .setRequired(false)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("ad_text")
              .setLabel("Teks Promosi / Deskripsi Server")
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1200)
          )
        );
        await interaction.showModal(modal);
      },
    },
    {
      moduleId: "partnership",
      customId: "part_anon_open",
      async execute(interaction) {
        const modal = new ModalBuilder()
          .setCustomId("part_modal_anon")
          .setTitle("Kotak Aspirasi & Anon Chat (100% Anonim)");
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("category")
              .setLabel("Kategori (Saran / Laporan / Curhat)")
              .setStyle(TextInputStyle.Short)
              .setValue("Aspirasi")
              .setRequired(true)
          ),
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("message")
              .setLabel("Tulis pesanmu (identitasmu 100% dirahasiakan)")
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1200)
          )
        );
        await interaction.showModal(modal);
      },
    },
    {
      moduleId: "partnership",
      matchPrefix: true,
      customId: "part_approve:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isHumas(interaction.member as GuildMember, cfg)) {
          await interaction.reply({ content: "❌ Khusus Humas/Admin.", ephemeral: true });
          return;
        }
        const id = Number(interaction.customId.split(":")[1]);
        const p = ctx.db.p4ops.updatePartner(interaction.guild.id, id, { status: "active" });
        if (!p) return;

        // Auto-post to partner channel
        const postChId = cfg.phase4.partnership.partnerChannelId;
        if (postChId) {
          const ch = await interaction.guild.channels.fetch(postChId).catch(() => null);
          if (ch && ch.isTextBased() && "send" in ch) {
            await (ch as TextBasedChannel & { send: Function })
              .send(buildPartnerPublicPost(cfg, p))
              .catch(() => {});
          }
        }
        await interaction.update(
          buildV2Update({
            accentColor: 0x10b981,
            eyebrow: `Partner #${p.id} · DISETUJUI`,
            title: `✅ ${p.serverName} Resmi Menjadi Partner!`,
            description: `Disetujui oleh <@${interaction.user.id}>${postChId ? ` & otomatis ter-post di <#${postChId}>` : ""}.`,
          }) as any
        );
      },
    },
    {
      moduleId: "partnership",
      matchPrefix: true,
      customId: "part_reject:",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        if (!isHumas(interaction.member as GuildMember, cfg)) return;
        const id = Number(interaction.customId.split(":")[1]);
        const p = ctx.db.p4ops.updatePartner(interaction.guild.id, id, { status: "paused" });
        if (!p) return;
        await interaction.update(
          buildV2Update({
            accentColor: 0xef4444,
            eyebrow: `Partner #${p.id} · DITOLAK`,
            title: `✖️ Pengajuan ${p.serverName} Ditolak`,
            description: `Diproses oleh <@${interaction.user.id}>.`,
          }) as any
        );
      },
    },
    {
      moduleId: "partnership",
      matchPrefix: true,
      customId: "part_anon_reply:",
      async execute(interaction) {
        const [, guildId, aspId] = interaction.customId.split(":");
        const modal = new ModalBuilder()
          .setCustomId(`part_modal_anon_reply:${guildId}:${aspId}`)
          .setTitle(`Balas ke Humas (Anon #${aspId})`);
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder()
              .setCustomId("reply")
              .setLabel("Balasanmu (tetap 100% anonim)")
              .setStyle(TextInputStyle.Paragraph)
              .setRequired(true)
              .setMaxLength(1200)
          )
        );
        await interaction.showModal(modal);
      },
    },
  ],

  modals: [
    {
      moduleId: "partnership",
      customId: "part_modal_apply",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const serverName = interaction.fields.getTextInputValue("server_name").trim();
        const inviteLink = interaction.fields.getTextInputValue("invite_link").trim();
        const tagsRaw = interaction.fields.getTextInputValue("tags").trim();
        const adText = interaction.fields.getTextInputValue("ad_text").trim();

        const p = ctx.db.p4ops.createPartner({
          guildId: interaction.guild.id,
          serverName,
          picUserId: interaction.user.id,
          picUsername: interaction.user.username,
          inviteLink,
          tags: tagsRaw ? tagsRaw.split(",").map((s) => s.trim()).filter(Boolean) : [],
          status: "pending",
          adText,
        });

        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const revChId = cfg.phase4.partnership.reviewChannelId;
        if (revChId) {
          const ch = await interaction.guild.channels.fetch(revChId).catch(() => null);
          if (ch && ch.isTextBased() && "send" in ch) {
            await (ch as TextBasedChannel & { send: Function })
              .send(
                buildV2Card({
                  accentColor: 0xf59e0b,
                  eyebrow: `Pengajuan Partnership #${p.id}`,
                  title: `🤝 ${p.serverName}`,
                  description:
                    `• **PIC:** <@${p.picUserId}> (\`${p.picUsername}\`)\n` +
                    `• **Invite:** ${p.inviteLink}\n` +
                    `• **Tags:** ${p.tags.join(", ") || "—"}\n\n` +
                    `**Teks Iklan:**\n${p.adText.slice(0, 1000)}`,
                  components: [
                    new ActionRowBuilder<ButtonBuilder>().addComponents(
                      new ButtonBuilder()
                        .setCustomId(`part_approve:${p.id}`)
                        .setLabel("Setujui & Auto-Post")
                        .setEmoji("✅")
                        .setStyle(ButtonStyle.Success),
                      new ButtonBuilder()
                        .setCustomId(`part_reject:${p.id}`)
                        .setLabel("Tolak")
                        .setEmoji("✖️")
                        .setStyle(ButtonStyle.Danger)
                    ),
                  ],
                })
              )
              .catch(() => {});
          }
        }

        await interaction.reply({
          content: `✅ Pengajuan Partnership **${serverName}** (#${p.id}) sudah dikirim ke tim Humas!`,
          ephemeral: true,
        });
      },
    },
    {
      moduleId: "partnership",
      customId: "part_modal_anon",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const category = interaction.fields.getTextInputValue("category").trim() || "Aspirasi";
        const text = interaction.fields.getTextInputValue("message").trim();
        const hash = `Anon #${crypto.createHash("sha256").update(`${interaction.guild.id}:${interaction.user.id}`).digest("hex").slice(0, 4).toUpperCase()}`;

        const asp = ctx.db.p4ops.createAnonAspiration({
          guildId: interaction.guild.id,
          senderHash: hash,
          senderUserId: interaction.user.id,
          category,
          text,
        });

        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const logChId = cfg.phase4.partnership.anonLogChannelId || cfg.phase4.partnership.reviewChannelId;
        if (logChId) {
          const ch = await interaction.guild.channels.fetch(logChId).catch(() => null);
          if (ch && ch.isTextBased() && "send" in ch) {
            await (ch as TextBasedChannel & { send: Function })
              .send(
                buildV2Card({
                  accentColor: 0x8b5cf6,
                  eyebrow: `Aspirasi Anonim #${asp.id} · ${asp.category}`,
                  title: `📮 Pesan Baru dari ${asp.senderHash}`,
                  description: `${text}\n\n*Balas 2-arah melalui Admin Studio → Staff & Humas → Aspirasi Anonim.*`,
                })
              )
              .catch(() => {});
          }
        }

        await interaction.reply({
          content: `📮 Aspirasi #${asp.id} terkirim sebagai **${hash}** (100% anonim). Jika tim Humas membalas, pesan akan masuk ke DM kamu!`,
          ephemeral: true,
        });
      },
    },
    {
      moduleId: "partnership",
      matchPrefix: true,
      customId: "part_modal_anon_reply:",
      async execute(interaction, ctx) {
        const [, guildId, aspId] = interaction.customId.split(":");
        const text = interaction.fields.getTextInputValue("reply").trim();
        const asp = ctx.db.p4ops.getAnonAspiration(guildId, Number(aspId));
        if (!asp || asp.status !== "open") {
          await interaction.reply({ content: "❌ Sesi aspirasi ini sudah ditutup.", ephemeral: true });
          return;
        }
        ctx.db.p4ops.appendAnonMessage(guildId, asp.id, {
          from: "member",
          authorLabel: asp.senderHash,
          text,
        });
        await interaction.reply({
          content: "✅ Balasan anonimmu sudah diteruskan ke tim Humas!",
          ephemeral: true,
        });
      },
    },
  ],
};
