import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  MessageFlags,
  type TextChannel,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";

const showcaseCooldown = new Map<string, number>();

export const showcaseModule: MerraModule = {
  id: "showcase",
  name: "Karya Pilihan & Showcase Auto-Thread",
  description: "Auto-Thread di channel #showcase, tombol ❤️ Apresiasi, & deteksi karya pilihan komunitas.",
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
            .send({
              content: `✨ Karya **${title}** dari <@${message.author.id}> sudah tercatat di Galeri Showcase! Beri apresiasi di bawah:`,
              components: [row],
            })
            .catch(() => null);
        }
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
        await interaction.update({ components: [row] });
      },
    },
  ],
};
