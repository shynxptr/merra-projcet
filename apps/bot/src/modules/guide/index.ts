import { createCanvas } from "@napi-rs/canvas";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  GatewayIntentBits,
  MessageFlags,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
} from "discord.js";
import type { GuildConfig, GuideTopic } from "@merra/shared";
import { defineModule } from "../../core/types.js";
import { getPublicSlugUrl } from "../../core/phase2-helpers.js";
import { buildV2Card } from "../../core/v2-ui.js";

function renderTopicPayload(
  config: GuildConfig,
  topic: GuideTopic,
  pageIdx: number,
  publicUrl: string,
  ephemeral = false
) {
  const safeIdx = Math.max(0, Math.min(pageIdx, topic.pages.length - 1));
  const navRow = new ActionRowBuilder<ButtonBuilder>();
  if (topic.pages.length > 1) {
    navRow.addComponents(
      new ButtonBuilder()
        .setCustomId(`guide:page:${topic.id}:${safeIdx - 1}`)
        .setLabel("◀ Sebelumnya")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safeIdx === 0),
      new ButtonBuilder()
        .setCustomId(`guide:page:${topic.id}:${safeIdx + 1}`)
        .setLabel("Berikutnya ▶")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safeIdx >= topic.pages.length - 1)
    );
  }
  navRow.addComponents(
    new ButtonBuilder()
      .setCustomId(`guide:fb:yes:${topic.id}`)
      .setLabel("👍 Membantu")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`guide:fb:no:${topic.id}`)
      .setLabel("👎 Masih Bingung")
      .setStyle(ButtonStyle.Secondary)
  );
  if (topic.quickActionType === "portal") {
    navRow.addComponents(
      new ButtonBuilder()
        .setLabel("Buka Portal")
        .setStyle(ButtonStyle.Link)
        .setURL(getPublicSlugUrl(publicUrl, config, topic.quickActionTarget))
    );
  }

  return buildV2Card({
    accentColor: config.brand.primaryColor,
    eyebrow: `${config.brand.serverName} · ${topic.category}`,
    title: `${topic.emoji} ${topic.title}`,
    description: topic.pages[safeIdx] || "—",
    components: [navRow],
    footer: `${topic.category} · Halaman ${safeIdx + 1}/${topic.pages.length} · ${config.brand.serverName}`,
    ephemeral,
  });
}

export async function renderServerCheatSheetPng(config: GuildConfig): Promise<Buffer> {
  const canvas = createCanvas(960, 540);
  const ctx = canvas.getContext("2d");

  // Background
  const grad = ctx.createLinearGradient(0, 0, 960, 540);
  grad.addColorStop(0, config.brand.surfaceColor || "#11131A");
  grad.addColorStop(1, "#0B0D14");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 540);

  // Accent bar
  ctx.fillStyle = config.brand.primaryColor || "#7C83FD";
  ctx.fillRect(0, 0, 960, 10);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 34px sans-serif";
  ctx.fillText(`${config.brand.serverName} — Server Cheat Sheet`, 42, 68);

  ctx.fillStyle = "#94A3B8";
  ctx.font = "18px sans-serif";
  ctx.fillText("1 gambar ringkas untuk langsung paham channel penting & command favorit member", 42, 102);

  // Left card: Favorite Commands
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  ctx.fillRect(42, 134, 420, 360);
  ctx.fillStyle = config.brand.primaryColor || "#7C83FD";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText("✨ Command Favorit Member", 64, 174);

  const cmds = [
    "/menu — Pusat 1-pintu semua fitur member",
    "/faq & /guide — Panduan & aturan server",
    "/intro & /profile — Kartu kenalan & profil",
    "/rolehub — Ambil role & Snooze Ping",
    "/booster — Custom Role 2-warna & sharing",
    "/kabar — Cek pengumuman, ultah & giveaway",
    "/notifikasi — Atur DM bot & privasi ultah",
  ];
  ctx.fillStyle = "#E2E8F0";
  ctx.font = "16px sans-serif";
  cmds.forEach((line, idx) => {
    ctx.fillText(`• ${line}`, 64, 214 + idx * 38);
  });

  // Right card: Channel & Friendly Rules
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  ctx.fillRect(496, 134, 422, 360);
  ctx.fillStyle = config.brand.secondaryColor || "#34D399";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText("📌 Aturan Santai & Highlight", 518, 174);

  const rules = config.phase2.guide.rules.slice(0, 4);
  ctx.fillStyle = "#E2E8F0";
  ctx.font = "16px sans-serif";
  rules.forEach((r, idx) => {
    ctx.fillText(`${r.number}. ${r.title}`, 518, 214 + idx * 72);
    ctx.fillStyle = "#94A3B8";
    ctx.font = "14px sans-serif";
    ctx.fillText(r.shortSummary.slice(0, 52), 536, 238 + idx * 72);
    ctx.fillStyle = "#E2E8F0";
    ctx.font = "16px sans-serif";
  });

  return canvas.toBuffer("image/png");
}

const smartNudgeCooldowns = new Map<string, number>();
const stickyMessageCounters = new Map<string, number>();

export const guideModule = defineModule({
  id: "guide",
  name: "Server Guide, Rules & FAQ",
  description: "Interactive /guide, /faq autocomplete, /info, /link, /kabar, Cheat Sheet Canvas & Tour.",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  events: [
    {
      name: Events.MessageCreate,
      moduleId: "guide",
      async execute(ctx, message) {
        if (message.author.bot || !message.guild) return;
        const cfg = ctx.db.getGuildConfig(message.guild.id, message.guild.name);
        if (!cfg.modules["guide"]?.enabled) return;

        // 1. Gentle Sticky for Channel Action Header Cards
        const header = cfg.phase2.guide.channelHeaders.find(
          (h) => h.channelId === message.channelId && h.gentleSticky
        );
        if (header) {
          const cnt = (stickyMessageCounters.get(message.channelId) ?? 0) + 1;
          if (cnt >= header.stickyAfterMessages) {
            stickyMessageCounters.set(message.channelId, 0);
            if (header.lastMessageId && "messages" in message.channel) {
              await message.channel.messages.delete(header.lastMessageId).catch(() => {});
            }
            const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder()
                .setCustomId(`guide:header_action:${header.actionType}:${header.id}`)
                .setLabel(header.buttonLabel || "Mulai")
                .setStyle(ButtonStyle.Primary)
            );
            if ("send" in message.channel) {
              const sent = await message.channel
                .send(
                  buildV2Card({
                    accentColor: cfg.brand.primaryColor,
                    eyebrow: `${cfg.brand.serverName} · Info Channel`,
                    title: header.title,
                    description: `${header.description}${header.friendlyRuleNote ? `\n\n📌 *${header.friendlyRuleNote}*` : ""}`,
                    components: [row],
                  })
                )
                .catch(() => null);
              if (sent) {
                header.lastMessageId = sent.id;
                ctx.db.saveGuildConfig(cfg);
              }
            }
          } else {
            stickyMessageCounters.set(message.channelId, cnt);
          }
        }

        // 2. Smart Keyword Helper (Non-spam, strict cooldown)
        const guide = cfg.phase2.guide;
        if (!guide.smartNudgeEnabled) return;
        if (guide.smartNudgeChannelIds.length > 0 && !guide.smartNudgeChannelIds.includes(message.channelId)) return;

        const lower = message.content.toLowerCase();
        if (lower.length < 8 || !lower.includes("?") && !lower.includes("cara") && !lower.includes("gimana")) return;

        const last = smartNudgeCooldowns.get(message.channelId) ?? 0;
        if (Date.now() - last < guide.smartNudgeCooldownSeconds * 1000) return;

        const matched = guide.topics.find((t) =>
          t.keywords.some((kw) => kw.length >= 3 && lower.includes(kw.toLowerCase()))
        );
        if (!matched) return;

        smartNudgeCooldowns.set(message.channelId, Date.now());
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`guide:page:${matched.id}:0`)
            .setLabel(`${matched.emoji} Lihat Panduan: ${matched.title}`.slice(0, 80))
            .setStyle(ButtonStyle.Secondary)
        );
        await message
          .reply({
            content: `💡 Mungkin panduan **${matched.title}** bisa membantu! (Klik untuk baca secara privat)`,
            components: [row],
          })
          .catch(() => {});
      },
    },
  ],
  commands: [
    {
      moduleId: "guide",
      data: new SlashCommandBuilder()
        .setName("guide")
        .setDescription("Buka Server Guide, Aturan Visual, Tour & Cheat Sheet."),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const topics = cfg.phase2.guide.topics;
        const rows: ActionRowBuilder<any>[] = [];
        if (topics.length > 0) {
          rows.push(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId("guide:topic_select")
                .setPlaceholder("Pilih topik panduan...")
                .addOptions(
                  topics.slice(0, 25).map((t) => ({
                    label: `${t.emoji} ${t.title}`.slice(0, 100),
                    value: t.id,
                    description: t.category.slice(0, 100),
                  }))
                )
            )
          );
        }

        rows.push(
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId("guide:tour:start")
              .setLabel("🌱 Baru di Sini? (Tour)")
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId("guide:cheatsheet")
              .setLabel("🖼️ Cheat Sheet 1-Gambar")
              .setStyle(ButtonStyle.Primary),
            new ButtonBuilder()
              .setLabel("🌐 Buka Halaman Publik")
              .setStyle(ButtonStyle.Link)
              .setURL(getPublicSlugUrl(ctx.env.publicUrl, cfg))
          )
        );

        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Server Guide`,
            title: `🧭 Server Guide — ${cfg.brand.serverName}`,
            description:
              "Pilih topik panduan di bawah ini, mulai **Tour Baru di Sini**, atau lihat **Server Cheat Sheet** 1-gambar!",
            components: rows,
            ephemeral: true,
          })
        );
      },
    },
    {
      moduleId: "guide",
      data: new SlashCommandBuilder()
        .setName("faq")
        .setDescription("Cari cepat jawaban panduan server secara privat.")
        .addStringOption((o) =>
          o.setName("topik").setDescription("Ketik kata kunci panduan").setRequired(true).setAutocomplete(true)
        ),
      async autocomplete(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const focused = interaction.options.getFocused().toLowerCase();
        const matches = cfg.phase2.guide.topics
          .filter(
            (t) =>
              t.title.toLowerCase().includes(focused) ||
              t.keywords.some((k) => k.toLowerCase().includes(focused))
          )
          .slice(0, 25);
        await interaction.respond(matches.map((t) => ({ name: `${t.emoji} ${t.title}`.slice(0, 100), value: t.id })));
      },
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const val = interaction.options.getString("topik", true);
        const topic =
          cfg.phase2.guide.topics.find((t) => t.id === val || t.slug === val) ??
          cfg.phase2.guide.topics.find((t) => t.title.toLowerCase().includes(val.toLowerCase()));
        if (!topic) {
          await interaction.reply({ content: "Topik FAQ tidak ditemukan. Coba ketik `/guide`!", flags: MessageFlags.Ephemeral });
          return;
        }
        ctx.db.p2.recordGuideEvent(interaction.guild.id, topic.id, "views");
        await interaction.reply(renderTopicPayload(cfg, topic, 0, ctx.env.publicUrl, true));
      },
    },
    {
      moduleId: "guide",
      data: new SlashCommandBuilder()
        .setName("info")
        .setDescription("Kirim kartu panduan ramah di chat untuk membantu member lain.")
        .addStringOption((o) =>
          o.setName("topik").setDescription("Pilih topik panduan").setRequired(true).setAutocomplete(true)
        ),
      async autocomplete(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const focused = interaction.options.getFocused().toLowerCase();
        const matches = cfg.phase2.guide.topics
          .filter((t) => t.title.toLowerCase().includes(focused))
          .slice(0, 25);
        await interaction.respond(matches.map((t) => ({ name: `${t.emoji} ${t.title}`.slice(0, 100), value: t.id })));
      },
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const val = interaction.options.getString("topik", true);
        const topic = cfg.phase2.guide.topics.find((t) => t.id === val || t.slug === val);
        if (!topic) {
          await interaction.reply({ content: "Topik tidak ditemukan.", flags: MessageFlags.Ephemeral });
          return;
        }
        ctx.db.p2.recordGuideEvent(interaction.guild.id, topic.id, "views");
        await interaction.reply(renderTopicPayload(cfg, topic, 0, ctx.env.publicUrl, false));
      },
    },
    {
      moduleId: "guide",
      data: new SlashCommandBuilder()
        .setName("link")
        .setDescription("Lihat semua tautan resmi & Resource Hub server."),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const links = cfg.phase2.guide.resources;
        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Resource Hub`,
            title: `🔗 Link & Resource Hub — ${cfg.brand.serverName}`,
            description:
              links.length > 0
                ? links
                    .map(
                      (l) =>
                        `${l.icon} **[${l.label}](${l.url.startsWith("http") ? l.url : getPublicSlugUrl(ctx.env.publicUrl, cfg, l.url)})** — ${l.description}`
                    )
                    .join("\n")
                : "Belum ada tautan ditambahkan di Studio.",
            ephemeral: true,
          })
        );
      },
    },
    {
      moduleId: "guide",
      data: new SlashCommandBuilder()
        .setName("kabar")
        .setDescription("Ada Kabar Apa? Ringkasan pengumuman, giveaway, ultah, countdown & changelog!"),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const goal = cfg.phase2.announcements.communityGoal;
        const countdowns = cfg.phase2.announcements.countdowns.filter((c) => c.enabled).slice(0, 3);
        const changelogs = cfg.phase2.guide.changelog.slice(0, 3);
        const fields: Array<{ name: string; value: string }> = [];

        if (goal.enabled) {
          const cur =
            goal.metric === "members"
              ? interaction.guild.memberCount
              : goal.metric === "boosts"
                ? interaction.guild.premiumSubscriptionCount ?? 0
                : goal.currentValue;
          const pct = Math.min(100, Math.round((cur / Math.max(1, goal.targetValue)) * 100));
          fields.push({ name: `🎯 ${goal.label}`, value: `**${cur} / ${goal.targetValue}** (${pct}%)` });
        }

        if (countdowns.length > 0) {
          fields.push({
            name: "⏳ Momen Mendatang",
            value: countdowns
              .map((c) => `• **${c.title}** — <t:${Math.floor(Date.parse(c.targetAt) / 1000)}:R>`)
              .join("\n"),
          });
        }

        if (changelogs.length > 0) {
          fields.push({
            name: "✨ Yang Baru di Server",
            value: changelogs.map((c) => `• \`${c.date}\` **${c.title}** — ${c.summary}`).join("\n"),
          });
        }

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setLabel("🌐 Buka Etalase Publik")
            .setStyle(ButtonStyle.Link)
            .setURL(getPublicSlugUrl(ctx.env.publicUrl, cfg))
        );
        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Kabar Terbaru`,
            title: `📰 Ada Kabar Apa? — ${cfg.brand.serverName}`,
            description: "Ringkasan cepat hal-hal terbaru di server biar kamu selalu nyambung!",
            fields,
            components: [row],
            ephemeral: true,
          })
        );
      },
    },
  ],
  selectMenus: [
    {
      customId: "guide:topic_select",
      moduleId: "guide",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.isStringSelectMenu()) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const topic = cfg.phase2.guide.topics.find((t) => t.id === interaction.values[0]);
        if (!topic) return;
        ctx.db.p2.recordGuideEvent(interaction.guild.id, topic.id, "views");
        await interaction.reply(renderTopicPayload(cfg, topic, 0, ctx.env.publicUrl, true));
      },
    },
    {
      customId: "guide:tour:interest",
      moduleId: "guide",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.isStringSelectMenu()) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const member = await interaction.guild.members.fetch(interaction.user.id);
        let applied = 0;
        for (const packId of interaction.values) {
          const pack = cfg.phase2.guide.tourInterests.find((p) => p.id === packId);
          for (const rid of pack?.roleIds ?? []) {
            if (rid && !member.roles.cache.has(rid)) {
              await member.roles.add(rid).catch(() => {});
              applied++;
            }
          }
        }
        await interaction.reply({
          content: `🎉 Mantap! Paket minatmu sudah disimpan (${applied} starter role dipasang). Lanjut bikin kartu kenalan lewat \`/intro\` ya!`,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],
  buttons: [
    {
      customId: "guide:page:",
      matchPrefix: true,
      moduleId: "guide",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const [, , topicId, pageStr] = interaction.customId.split(":");
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const topic = cfg.phase2.guide.topics.find((t) => t.id === topicId);
        if (!topic) return;
        await interaction.reply(renderTopicPayload(cfg, topic, Number(pageStr) || 0, ctx.env.publicUrl, true));
      },
    },
    {
      customId: "guide:fb:",
      matchPrefix: true,
      moduleId: "guide",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const [, , vote, topicId] = interaction.customId.split(":");
        ctx.db.p2.recordGuideEvent(interaction.guild.id, topicId, vote === "yes" ? "helpful_yes" : "helpful_no");
        if (vote === "yes") {
          await interaction.reply({ content: "💛 Terima kasih atas feedback-nya!", flags: MessageFlags.Ephemeral });
          return;
        }
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const firstCat = cfg.phase2.tickets.categories[0];
        const row = firstCat
          ? [
              new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder()
                  .setCustomId(`tickets:open:${firstCat.id}`)
                  .setLabel("🎫 Tanya Staff Sekarang")
                  .setStyle(ButtonStyle.Primary)
              ),
            ]
          : [];
        await interaction.reply({
          content: "Masih bingung? Tidak apa-apa — klik tombol di bawah untuk langsung buka tiket ke tim staff kami!",
          components: row,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    {
      customId: "guide:tour:start",
      moduleId: "guide",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const interests = cfg.phase2.guide.tourInterests;
        const rows: ActionRowBuilder<any>[] = [];
        if (interests.length > 0) {
          rows.push(
            new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
              new StringSelectMenuBuilder()
                .setCustomId("guide:tour:interest")
                .setPlaceholder("Pilih 1–3 minatmu...")
                .setMinValues(1)
                .setMaxValues(Math.min(3, interests.length))
                .addOptions(
                  interests.map((i) => ({ label: `${i.emoji} ${i.label}`.slice(0, 100), value: i.id }))
                )
            )
          );
        }
        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.secondaryColor,
            eyebrow: `${cfg.brand.serverName} · Onboarding Santai`,
            title: "🌱 Baru di Sini? Checklist Santai 3 Langkah!",
            description:
              "Kamu bebas langsung chat kapan saja tanpa gate. Biar makin seru, coba 3 langkah ringan ini:\n\n" +
              "1️⃣ **Pilih 1–3 minatmu di bawah** *(otomatis pasang starter role)*\n" +
              "2️⃣ **Kenalan pakai `/intro`** *(langsung jadi Canvas Intro Card!)*\n" +
              "3️⃣ **Ketik `/menu`** kapan saja untuk buka semua fitur self-service.",
            components: rows,
            ephemeral: true,
          })
        );
      },
    },
    {
      customId: "guide:cheatsheet",
      moduleId: "guide",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const buf = await renderServerCheatSheetPng(cfg);
        ctx.db.p2.bumpMetric(interaction.guild.id, "cards_generated");
        const file = new AttachmentBuilder(buf, { name: "server-cheat-sheet.png" });
        await interaction.editReply({ files: [file] });
      },
    },
  ],
});
