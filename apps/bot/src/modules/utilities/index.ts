import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  GatewayIntentBits,
  MessageFlags,
  ModalBuilder,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { defineModule } from "../../core/types.js";
import { getPublicSlugUrl, parseDurationMs, safeSendMemberDM } from "../../core/phase2-helpers.js";
import { buildV2Card, buildV2Update } from "../../core/v2-ui.js";
import { activatePingSnooze, restorePingSnooze } from "../rolehub/index.js";
import { isRecentJoinForAntiDoublePing } from "../welcome/index.js";

function parseColor(hex: string): number {
  return Number.parseInt(hex.replace("#", ""), 16) || 0x7c83fd;
}

const firstChatGreeted = new Set<string>();
const welcomerPingCooldown = new Map<string, number>();

function buildSocialFixLink(content: string): string | null {
  const xMatch = content.match(/https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\/([^\s]+)/i);
  if (xMatch) return `https://fxtwitter.com/${xMatch[1]}`;
  const ttMatch = content.match(/https?:\/\/(?:www\.|vm\.|vt\.)?tiktok\.com\/([^\s]+)/i);
  if (ttMatch) return `https://vxtiktok.com/${ttMatch[1]}`;
  const igMatch = content.match(/https?:\/\/(?:www\.)?instagram\.com\/(reel|p)\/([^\s]+)/i);
  if (igMatch) return `https://ddinstagram.com/${igMatch[1]}/${igMatch[2]}`;
  const rdMatch = content.match(/https?:\/\/(?:www\.)?reddit\.com\/([^\s]+)/i);
  if (rdMatch) return `https://rxddit.com/${rdMatch[1]}`;
  return null;
}

function buildNotifikasiPayload(
  guildId: string,
  userId: string,
  ctx: import("../../core/types.js").BotContext,
  forUpdate = false
) {
  const prefs = ctx.db.p2.getMemberPrefs(guildId, userId);
  const unreadFallback = prefs.fallbackInbox.filter((f) => !f.read).length;

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("util:pref:dmReminder").setLabel("Reminder").setStyle(prefs.dmReminder ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("util:pref:dmBookmark").setLabel("Bookmark").setStyle(prefs.dmBookmark ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("util:pref:dmTranscript").setLabel("Transcript").setStyle(prefs.dmTranscript ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("util:pref:dmCapsule").setLabel("Time Capsule").setStyle(prefs.dmCapsule ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("util:pref:dmBirthday").setLabel("Ultah/Giveaway").setStyle(prefs.dmBirthday ? ButtonStyle.Success : ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("util:bday_privacy").setLabel("🎂 Ganti Privasi Ultah").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("util:fallback_inbox").setLabel(`📥 Pesan Tertunda (${unreadFallback})`).setStyle(ButtonStyle.Secondary)
  );

  const opts = {
    accentColor: 0x7c83fd,
    eyebrow: "Preferensi Member",
    title: "🔔 Pengaturan DM Bot & Privasi Ultah",
    description:
      `Atur pesan apa saja yang boleh dikirim bot ke DM kamu (1 klik toggle):\n\n` +
      `• Reminder Pribadi: ${prefs.dmReminder ? "✅ ON" : "❌ OFF"}\n` +
      `• Bookmark Pesan: ${prefs.dmBookmark ? "✅ ON" : "❌ OFF"}\n` +
      `• Transcript Tiket: ${prefs.dmTranscript ? "✅ ON" : "❌ OFF"}\n` +
      `• Time Capsule: ${prefs.dmCapsule ? "✅ ON" : "❌ OFF"}\n` +
      `• Ucapan Ultah & Giveaway: ${prefs.dmBirthday ? "✅ ON" : "❌ OFF"}\n` +
      `• Mode Perayaan Ultah/Anniversary: **${
        prefs.birthdayPrivacy === "public"
          ? "Publik di Channel"
          : prefs.birthdayPrivacy === "dm"
            ? "Privat via DM"
            : "Off"
      }**` +
      (unreadFallback > 0 ? `\n\n📥 **${unreadFallback} pesan tertunda** (saat DM tertutup) tersedia untuk dibaca!` : ""),
    components: [row1, row2],
  };

  return forUpdate ? buildV2Update(opts) : buildV2Card({ ...opts, ephemeral: true });
}

let reminderTimer: NodeJS.Timeout | null = null;

export const utilitiesModule = defineModule({
  id: "utilities",
  name: "Member Comfort Utilities",
  description: "/menu Hub, AFK, Hiatus + Leave Note, Reminders, Bookmarks, Auto-Fix Social Embeds & /notifikasi.",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  onInit(ctx) {
    if (reminderTimer) clearInterval(reminderTimer);
    reminderTimer = setInterval(async () => {
      const due = ctx.db.p2.listDueReminders(new Date().toISOString());
      for (const r of due) {
        ctx.db.p2.markReminderDelivered(r.id);
        await safeSendMemberDM({
          ctx,
          guildId: r.guildId,
          userId: r.userId,
          prefKey: "dmReminder",
          title: "⏰ Pengingat Pribadimu!",
          content: r.message,
        });
      }
    }, 30_000);
  },
  onShutdown() {
    if (reminderTimer) clearInterval(reminderTimer);
  },
  events: [
    {
      name: Events.MessageCreate,
      moduleId: "utilities",
      async execute(ctx, message) {
        if (message.author.bot || !message.guild) return;
        const cfg = ctx.db.getGuildConfig(message.guild.id, message.guild.name);
        if (!cfg.modules["utilities"]?.enabled) return;

        // 1. Auto-clear AFK / Hiatus when member speaks
        const selfAfk = ctx.db.p2.clearAfk(message.guild.id, message.author.id);
        if (selfAfk) {
          if (selfAfk.mode === "hiatus" && message.member) {
            await restorePingSnooze(message.member, ctx);
            const notesText =
              selfAfk.leftMessages.length > 0
                ? `\n\n💌 **Pesan yang dititipkan selama kamu hiatus (${selfAfk.leftMessages.length}):**\n` +
                  selfAfk.leftMessages.slice(-5).map((n) => `• **${n.fromName}**: ${n.content}`).join("\n")
                : "";
            const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder()
                .setLabel("📰 Ada Kabar Apa? (Portal)")
                .setStyle(ButtonStyle.Link)
                .setURL(getPublicSlugUrl(ctx.env.publicUrl, cfg))
            );
            await message
              .reply({
                content: `👋 **Welcome back, ${message.member.displayName}!** Status Hiatus & Ping Snooze kamu sudah dimatikan.${notesText}`,
                components: [row],
              })
              .catch(() => {});
          } else {
            await message.reply("👋 Selamat datang kembali! Status AFK kamu sudah dinonaktifkan.").catch(() => {});
          }
        }

        // 2. Notify if mentioning an AFK / Hiatus member (+ Leave a Note button for Hiatus!)
        for (const mentioned of message.mentions.users.values()) {
          if (mentioned.id === message.author.id) continue;
          const targetAfk = ctx.db.p2.getAfk(message.guild.id, mentioned.id);
          if (!targetAfk) continue;
          const components =
            targetAfk.mode === "hiatus"
              ? [
                  new ActionRowBuilder<ButtonBuilder>().addComponents(
                    new ButtonBuilder()
                      .setCustomId(`util:hiatus_note:${mentioned.id}`)
                      .setLabel("💌 Titip Pesan Singkat")
                      .setStyle(ButtonStyle.Secondary)
                  ),
                ]
              : [];
          await message
            .reply({
              content:
                targetAfk.mode === "hiatus"
                  ? `🌙 **${mentioned.username}** sedang **Hiatus**: *${targetAfk.reason}*`
                  : `💤 **${mentioned.username}** sedang **AFK**: *${targetAfk.reason}*`,
              components,
            })
            .catch(() => {});
          break;
        }

        // 3. Auto-Fix Social Embeds
        const utilCfg = cfg.phase2.utilities;
        if (utilCfg.socialEmbedFixEnabled) {
          const allowed =
            utilCfg.socialEmbedChannelIds.length === 0 ||
            utilCfg.socialEmbedChannelIds.includes(message.channelId);
          if (allowed) {
            const fixed = buildSocialFixLink(message.content);
            if (fixed) {
              if (utilCfg.socialEmbedMode === "button") {
                const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
                  new ButtonBuilder().setLabel("▶️ Lihat Preview Rapi").setStyle(ButtonStyle.Link).setURL(fixed)
                );
                await message.reply({ content: "✨ Preview media tersedia:", components: [row] }).catch(() => {});
              } else {
                await message.reply({ content: `✨ [Preview Media](${fixed})`, allowedMentions: { repliedUser: false } }).catch(() => {});
              }
            }
          }
        }

        // 4. First-Chat Warm Welcome (+ Tim Penyambut soft-ping + Anti-Double-Ping)
        const wu = cfg.phase2.guide.welcomeUpgrades;
        if (wu.firstChatWelcomeEnabled) {
          const key = `${message.guild.id}:${message.author.id}`;
          const inAllowedChannel =
            wu.firstChatChannelIds.length === 0 || wu.firstChatChannelIds.includes(message.channelId);
          const joinedAt = message.member?.joinedTimestamp ?? 0;
          const isNewMember = joinedAt > 0 && Date.now() - joinedAt < 24 * 3600_000;
          if (inAllowedChannel && isNewMember && !firstChatGreeted.has(key)) {
            firstChatGreeted.add(key);
            if (wu.firstChatReaction) {
              await message.react(wu.firstChatReaction).catch(() => {});
            }
            // Anti-double-ping: skip extra chat ping if welcome card was just sent < antiDoublePingSeconds ago
            if (!isRecentJoinForAntiDoublePing(message.guild.id, message.author.id, wu.antiDoublePingSeconds)) {
              let extraPing = "";
              if (wu.welcomerRoleId) {
                const lastPing = welcomerPingCooldown.get(message.guild.id) ?? 0;
                if (Date.now() - lastPing >= wu.welcomerCooldownMinutes * 60_000) {
                  welcomerPingCooldown.set(message.guild.id, Date.now());
                  extraPing = ` <@&${wu.welcomerRoleId}>`;
                }
              }
              const greetText = wu.firstChatMessage
                .replace(/\{user\}/g, `<@${message.author.id}>`)
                .replace(/\{server_name\}/g, cfg.brand.serverName || message.guild.name);
              await message.reply({ content: `${greetText}${extraPing}` }).catch(() => {});
            }
          }
        }
      },
    },
  ],
  commands: [
    {
      moduleId: "utilities",
      data: new SlashCommandBuilder()
        .setName("menu")
        .setDescription("Pusat 1-pintu semua fitur self-service member (anti lupa command!)."),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const firstCat = cfg.phase2.tickets.categories[0];

        const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId("rolehub:myroles").setLabel("🎭 Role Saya").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("guide:tour:start").setLabel("🌱 Tour Baru di Sini").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("guide:cheatsheet").setLabel("🖼️ Cheat Sheet").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("util:open_prefs").setLabel("🔔 Atur DM Bot").setStyle(ButtonStyle.Secondary)
        );
        const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
          ...(firstCat
            ? [
                new ButtonBuilder()
                  .setCustomId(`tickets:open:${firstCat.id}`)
                  .setLabel("🎫 Buka Tiket Bantuan")
                  .setStyle(ButtonStyle.Primary),
              ]
            : []),
          new ButtonBuilder()
            .setLabel("🌐 Buka Member Portal")
            .setStyle(ButtonStyle.Link)
            .setURL(getPublicSlugUrl(ctx.env.publicUrl, cfg, "portal"))
        );

        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Member Self-Service Hub`,
            title: `✨ Menu Member — ${cfg.brand.serverName}`,
            description:
              "Semua fitur self-service dalam 1 tempat! Klik tombol di bawah atau buka **Member Portal**:\n\n" +
              "• **Identitas**: `/intro`, `/profile`, `/preview`, `/nick`\n" +
              "• **Booster & Perks**: `/booster`, `/twibbon`, `/ucapan`\n" +
              "• **Komunitas**: `/kabar`, `/faq`, `/kamus`, `/bantu`, `/pasal`\n" +
              "• **Kenyamanan**: `/afk`, `/hiatus`, `/remind`, `/notifikasi`",
            components: [row1, row2],
            ephemeral: true,
          })
        );
      },
    },
    {
      moduleId: "utilities",
      data: new SlashCommandBuilder()
        .setName("afk")
        .setDescription("Pasang status AFK sementara.")
        .addStringOption((o) => o.setName("alasan").setDescription("Alasan AFK").setMaxLength(160)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const reason = interaction.options.getString("alasan") || "Sedang AFK sebentar";
        ctx.db.p2.setAfk(interaction.guild.id, interaction.user.id, "afk", reason);
        await interaction.reply({ content: `💤 Status AFK aktif: *${reason}*`, flags: MessageFlags.Ephemeral });
      },
    },
    {
      moduleId: "utilities",
      data: new SlashCommandBuilder()
        .setName("hiatus")
        .setDescription("Aktifkan Mode Hiatus (otomatis menyalakan Ping Snooze & izinkan titip pesan).")
        .addStringOption((o) =>
          o.setName("durasi").setDescription("Contoh: 3d, 7d, 12h").setRequired(true)
        )
        .addStringOption((o) => o.setName("alasan").setDescription("Alasan hiatus (misal: Lagi UAS)").setMaxLength(160)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const durRaw = interaction.options.getString("durasi", true);
        const ms = parseDurationMs(durRaw);
        if (!ms) {
          await interaction.reply({ content: "Format durasi tidak valid. Gunakan contoh: `12h`, `3d`, `7d`.", flags: MessageFlags.Ephemeral });
          return;
        }
        const reason = interaction.options.getString("alasan") || "Sedang Hiatus";
        const expiresAt = new Date(Date.now() + ms).toISOString();
        ctx.db.p2.setAfk(interaction.guild.id, interaction.user.id, "hiatus", reason, expiresAt);

        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const snoozed = await activatePingSnooze(member, cfg, ctx, Math.ceil(ms / 3600_000));

        await interaction.reply({
          content:
            `🌙 **Mode Hiatus aktif** hingga <t:${Math.floor(Date.parse(expiresAt) / 1000)}:F> (*${reason}*).\n` +
            (snoozed.length > 0 ? `🔕 **${snoozed.length} role ping** dijeda otomatis selama hiatus.` : ""),
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    {
      moduleId: "utilities",
      data: new SlashCommandBuilder()
        .setName("remind")
        .setDescription("Pasang pengingat pribadi yang dikirim ke DM.")
        .addStringOption((o) => o.setName("waktu").setDescription("Contoh: 30m, 2h, 1d").setRequired(true))
        .addStringOption((o) => o.setName("pesan").setDescription("Apa yang ingin diingatkan?").setRequired(true).setMaxLength(280)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const ms = parseDurationMs(interaction.options.getString("waktu", true));
        if (!ms || ms > 30 * 86400_000) {
          await interaction.reply({ content: "Format waktu tidak valid (maks 30d). Contoh: `30m`, `2h`, `1d`.", flags: MessageFlags.Ephemeral });
          return;
        }
        const msg = interaction.options.getString("pesan", true);
        const remindAt = new Date(Date.now() + ms).toISOString();
        ctx.db.p2.createReminder(interaction.guild.id, interaction.user.id, interaction.channelId, msg, remindAt);
        await interaction.reply({
          content: `⏰ Siap! Aku akan mengingatkanmu <t:${Math.floor(Date.parse(remindAt) / 1000)}:R>: *${msg}*`,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    {
      moduleId: "utilities",
      data: new SlashCommandBuilder()
        .setName("bookmark")
        .setDescription("Simpan pesan penting ke DM kamu berdasarkan Message ID.")
        .addStringOption((o) => o.setName("message_id").setDescription("ID pesan di channel ini").setRequired(true)),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.channel || !("messages" in interaction.channel)) return;
        const msgId = interaction.options.getString("message_id", true).trim();
        const target = await interaction.channel.messages.fetch(msgId).catch(() => null);
        if (!target) {
          await interaction.reply({ content: "Pesan tidak ditemukan di channel ini.", flags: MessageFlags.Ephemeral });
          return;
        }
        ctx.db.p2.addBookmark({
          guildId: interaction.guild.id,
          userId: interaction.user.id,
          channelId: target.channelId,
          messageId: target.id,
          authorName: target.author.username,
          content: target.content || "[Lampiran/Embed]",
          jumpUrl: target.url,
        });
        await safeSendMemberDM({
          ctx,
          guildId: interaction.guild.id,
          userId: interaction.user.id,
          prefKey: "dmBookmark",
          title: `🔖 Bookmark dari @${target.author.username}`,
          content: `${target.content || "[Lampiran/Embed]"}\n\n🔗 ${target.url}`,
        });
        await interaction.reply({ content: "🔖 Pesan berhasil di-bookmark!", flags: MessageFlags.Ephemeral });
      },
    },
    {
      moduleId: "utilities",
      data: new SlashCommandBuilder()
        .setName("notifikasi")
        .setDescription("Atur toggle DM bot & privasi perayaan ulang tahunmu."),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.reply(buildNotifikasiPayload(interaction.guild.id, interaction.user.id, ctx, false) as any);
      },
    },
  ],
  buttons: [
    {
      customId: "util:open_prefs",
      moduleId: "utilities",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        await interaction.reply(buildNotifikasiPayload(interaction.guild.id, interaction.user.id, ctx, false) as any);
      },
    },
    {
      customId: "util:pref:",
      matchPrefix: true,
      moduleId: "utilities",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const key = interaction.customId.slice("util:pref:".length) as
          | "dmReminder"
          | "dmBookmark"
          | "dmTranscript"
          | "dmCapsule"
          | "dmBirthday";
        const prefs = ctx.db.p2.getMemberPrefs(interaction.guild.id, interaction.user.id);
        prefs[key] = !prefs[key];
        if (key === "dmBirthday") prefs.dmGiveaway = prefs.dmBirthday;
        ctx.db.p2.saveMemberPrefs(prefs);
        await interaction.update(buildNotifikasiPayload(interaction.guild.id, interaction.user.id, ctx, true) as any);
      },
    },
    {
      customId: "util:bday_privacy",
      moduleId: "utilities",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const prefs = ctx.db.p2.getMemberPrefs(interaction.guild.id, interaction.user.id);
        const order: Array<"public" | "dm" | "off"> = ["public", "dm", "off"];
        prefs.birthdayPrivacy = order[(order.indexOf(prefs.birthdayPrivacy) + 1) % order.length];
        ctx.db.p2.saveMemberPrefs(prefs);
        await interaction.update(buildNotifikasiPayload(interaction.guild.id, interaction.user.id, ctx, true) as any);
      },
    },
    {
      customId: "util:fallback_inbox",
      moduleId: "utilities",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const prefs = ctx.db.p2.getMemberPrefs(interaction.guild.id, interaction.user.id);
        if (prefs.fallbackInbox.length === 0) {
          await interaction.reply({ content: "📥 Tidak ada pesan tertunda.", flags: MessageFlags.Ephemeral });
          return;
        }
        const text = prefs.fallbackInbox
          .slice(-8)
          .reverse()
          .map((m) => `• **${m.title}** — ${m.content.slice(0, 180)}`)
          .join("\n");
        prefs.fallbackInbox = prefs.fallbackInbox.map((m) => ({ ...m, read: true }));
        ctx.db.p2.saveMemberPrefs(prefs);
        await interaction.reply({ content: `📥 **Pesan Tertunda (Saat DM Tertutup):**\n${text}`, flags: MessageFlags.Ephemeral });
      },
    },
    {
      customId: "util:hiatus_note:",
      matchPrefix: true,
      moduleId: "utilities",
      async execute(interaction) {
        const targetId = interaction.customId.slice("util:hiatus_note:".length);
        const modal = new ModalBuilder()
          .setCustomId(`util:hiatus_note_submit:${targetId}`)
          .setTitle("💌 Titip Pesan Singkat");
        const input = new TextInputBuilder()
          .setCustomId("note")
          .setLabel("Pesan singkat untuk dia saat kembali:")
          .setStyle(TextInputStyle.Short)
          .setMaxLength(200)
          .setRequired(true);
        modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
        await interaction.showModal(modal);
      },
    },
  ],
  modals: [
    {
      customId: "util:hiatus_note_submit:",
      matchPrefix: true,
      moduleId: "utilities",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const targetId = interaction.customId.slice("util:hiatus_note_submit:".length);
        const note = interaction.fields.getTextInputValue("note");
        ctx.db.p2.addHiatusNote(interaction.guild.id, targetId, interaction.user.id, interaction.user.username, note);
        await interaction.reply({
          content: "💌 Pesanmu sudah dititipkan! Akan langsung muncul saat dia selesai hiatus.",
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],
});
