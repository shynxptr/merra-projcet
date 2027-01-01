import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  MessageFlags,
  SlashCommandBuilder,
  type TextChannel,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";
import { buildV2Card, buildV2Update } from "../../core/v2-ui.js";

const showcaseCooldown = new Map<string, number>();

export const showcaseModule: MerraModule = {
  id: "showcase",
  name: "Karya Pilihan & Showcase Auto-Thread",
  description: "Auto-Thread di channel #showcase, tombol ❤️ Apresiasi, & galeri /showcase karya pilihan komunitas.",
  events: [
    {
      name: Events.MessageCreate,
      moduleId: "showcase",
      async execute(ctx, message) {
        if (message.author.bot || !message.guild) return;
        const cfg = ctx.db.getGuildConfig(message.guild.id, message.guild.name);
        const sCfg = cfg.phase2.community;
        if (!sCfg.showcaseChannelId || message.channelId !== sCfg.showcaseChannelId) return;
        if (message.attachments.size === 0 && !message.content.includes("http")) return;

        // Per-channel gentle rate-limit (15s)
        const key = `${message.guild.id}:${message.channelId}:${message.author.id}`;
        const now = Date.now();
        if ((showcaseCooldown.get(key) ?? 0) > now) return;
        showcaseCooldown.set(key, now + 15_000);

        const firstAtt = Array.from(message.attachments.values())[0] as { url?: string } | undefined;
        const title = (message.content.split("\n")[0] || `Karya oleh ${message.author.username}`).slice(0, 90);

        let threadId: string | null = null;
        try {
          const thread = await message.startThread({
            name: `🎨 ${title}`.slice(0, 95),
            autoArchiveDuration: 1440,
          });
          threadId = thread.id;
        } catch {
          threadId = null;
        }

        const post = ctx.db.p2.createShowcasePost({
          guildId: message.guild.id,
          channelId: message.channelId,
          messageId: message.id,
          threadId,
          authorId: message.author.id,
          authorName: message.member?.displayName || message.author.username,
          title,
          category: sCfg.showcaseCategories[0] || "Umum",
          imageUrl: firstAtt?.url || "",
        });

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`showcase:like:${post.id}`).setLabel("❤️ Apresiasi (0)").setStyle(ButtonStyle.Secondary)
        );
        const target = (threadId ? message.guild.channels.cache.get(threadId) : message.channel) as TextChannel | undefined;
        if (target?.isTextBased()) {
          await target
            .send(
              buildV2Card({
                accentColor: cfg.brand.primaryColor || 0xec4899,
                eyebrow: `${cfg.brand.serverName} · Showcase Gallery`,
                title: `✨ ${title}`,
                description: `Karya dari <@${message.author.id}> sudah tercatat di Galeri Showcase! Beri apresiasi dengan klik tombol di bawah.`,
                components: [row],
              }) as any
            )
            .catch(() => null);
        }
      },
    },
  ],
  commands: [
    {
      moduleId: "showcase",
      data: new SlashCommandBuilder()
        .setName("showcase")
        .setDescription("🎨 Lihat Galeri Karya Pilihan & Karya Terbaru komunitas")
        .addStringOption((o) =>
          o
            .setName("urutkan")
            .setDescription("Urutkan galeri berdasarkan apresiasi terbanyak atau terbaru")
            .addChoices(
              { name: "🏆 Karya Pilihan (Terbanyak ❤️)", value: "top" },
              { name: "🆕 Karya Terbaru", value: "latest" }
            )
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const sort = interaction.options.getString("urutkan") || "top";
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const posts = ctx.db.p2.listShowcasePosts(interaction.guild.id, undefined, 25);
        if (!posts.length) {
          await interaction.reply(
            buildV2Card({
              accentColor: "#64748B",
              title: "🎨 Galeri Showcase Masih Kosong",
              description: "Kirim karya (gambar/link) di channel Showcase untuk langsung masuk ke galeri komunitas!",
              ephemeral: true,
            })
          );
          return;
        }
        const ordered =
          sort === "top"
            ? [...posts].sort((a, b) => b.likes.length - a.likes.length).slice(0, 8)
            : posts.slice(0, 8);
        const topPost = ordered[0];
        const lines = ordered.map((p, i) => {
          const jump = `https://discord.com/channels/${interaction.guild!.id}/${p.channelId}/${p.messageId}`;
          return `**${i + 1}.** [${p.title}](${jump}) — *${p.authorName}* · ❤️ **${p.likes.length}**`;
        });
        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor || 0xec4899,
            eyebrow: `${cfg.brand.serverName} · Community Showcase`,
            title: sort === "top" ? "🏆 Karya Pilihan Komunitas" : "🆕 Karya Terbaru Komunitas",
            description: lines.join("\n"),
            imageUrl: topPost?.imageUrl && /^https?:\/\//i.test(topPost.imageUrl) ? topPost.imageUrl : undefined,
            footer: `Total ${posts.length} karya tercatat · Klik ❤️ di thread karya untuk mendukung kreator!`,
          })
        );
      },
    },
  ],
  buttons: [
    {
      customId: "showcase:like:",
      matchPrefix: true,
      moduleId: "showcase",
      async execute(interaction, ctx) {
        const postId = interaction.customId.split(":")[2];
        const res = ctx.db.p2.toggleShowcaseLike(postId, interaction.user.id);
        if (!res) {
          await interaction.reply({ content: "Karya tidak ditemukan.", flags: MessageFlags.Ephemeral });
          return;
        }
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`showcase:like:${postId}`).setLabel(`❤️ Apresiasi (${res.count})`).setStyle(ButtonStyle.Secondary)
        );
        await interaction.update(
          buildV2Update({
            accentColor: 0xec4899,
            eyebrow: "Showcase Gallery",
            title: "✨ Apresiasi Tercatat!",
            description: `Total apresiasi karya ini sekarang: **❤️ ${res.count}**`,
            components: [row],
          }) as any
        );
      },
    },
  ],
};
