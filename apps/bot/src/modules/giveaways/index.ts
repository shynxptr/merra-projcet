import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type GuildMember,
  type TextChannel,
} from "discord.js";
import type { MerraModule } from "../../core/types.js";
import { renderGiveawayWinnerBannerPng } from "../../core/phase2-canvas.js";
import { getReadOnlyNotice, parseDurationMs, safeSendMemberDM } from "../../core/phase2-helpers.js";
import { buildV2Card, buildV2Update } from "../../core/v2-ui.js";

let giveawayInterval: NodeJS.Timeout | null = null;

async function finalizeGiveaway(ctx: Parameters<NonNullable<MerraModule["onInit"]>>[0], giveawayId: string) {
  const gw = ctx.db.p2.getGiveaway(giveawayId);
  if (!gw) return;
  const guild = ctx.client.guilds.cache.get(gw.guildId);
  const draw = ctx.db.p2.drawGiveawayWinners(giveawayId);
  if (!guild) return;

  const cfg = ctx.db.getGuildConfig(guild.id, guild.name);
  const winnerNames: string[] = [];
  for (const wid of draw.winnerIds) {
    const m = await guild.members.fetch(wid).catch(() => null);
    winnerNames.push(m?.displayName || wid);
    await safeSendMemberDM({
      ctx,
      guildId: guild.id,
      userId: wid,
      prefKey: "dmGiveaway",
      title: `🎉 Kamu Menang Giveaway: ${gw.prize}!`,
      content: `Selamat! Kamu terpilih sebagai pemenang **${gw.prize}** di **${guild.name}**. Klik tombol **🎉 Klaim Hadiah** di channel giveaway ya!`,
    });
  }

  const ch = guild.channels.cache.get(gw.channelId) as TextChannel | undefined;
  if (ch?.isTextBased()) {
    const png = await renderGiveawayWinnerBannerPng({
      prize: gw.prize,
      winners: winnerNames,
      serverName: guild.name,
      totalParticipants: draw.totalParticipants,
      primaryColor: cfg.brand.primaryColor,
    });
    const row =
      draw.winnerIds.length > 0
        ? [
            new ActionRowBuilder<ButtonBuilder>().addComponents(
              new ButtonBuilder()
                .setCustomId(`giveaway:claim:${gw.id}`)
                .setLabel("🎉 Klaim Hadiah")
                .setStyle(ButtonStyle.Success)
            ),
          ]
        : [];
    await ch
      .send({
        content:
          draw.winnerIds.length > 0
            ? `🎉 **Giveaway Selesai!** Selamat kepada ${draw.winnerIds.map((id) => `<@${id}>`).join(", ")} yang memenangkan **${gw.prize}**!\n` +
              `_Transparansi undian: ${draw.totalParticipants} peserta unik · ${draw.totalTickets} total tiket (termasuk bonus Booster)._`
            : `🎁 Giveaway **${gw.prize}** telah berakhir tanpa peserta.`,
        files: [new AttachmentBuilder(png, { name: "giveaway-winner.png" })],
        components: row,
      })
      .catch(() => null);
  }
}

export const giveawaysModule: MerraModule = {
  id: "giveaways",
  name: "Community Giveaways & Fair-Play Undian",
  description: "Giveaway 1-klik, bonus Booster, syarat role ramah, transparansi undian, tombol Klaim Hadiah & Winner Banner.",
  onInit(ctx) {
    if (giveawayInterval) clearInterval(giveawayInterval);
    giveawayInterval = setInterval(async () => {
      try {
        const due = ctx.db.p2.listDueGiveaways(new Date().toISOString());
        for (const gw of due) {
          await finalizeGiveaway(ctx, gw.id);
        }
      } catch (err) {
        ctx.logger.error("Giveaway scheduler error:", err);
      }
    }, 30_000);
  },
  onShutdown() {
    if (giveawayInterval) clearInterval(giveawayInterval);
  },
  commands: [
    {
      moduleId: "giveaways",
      data: new SlashCommandBuilder()
        .setName("giveaway")
        .setDescription("🎁 Buat, undi, atau reroll Giveaway komunitas")
        .addSubcommand((sub) =>
          sub
            .setName("buat")
            .setDescription("Buat giveaway baru di channel ini")
            .addStringOption((o) => o.setName("hadiah").setDescription("Nama hadiah").setRequired(true).setMaxLength(120))
            .addStringOption((o) => o.setName("durasi").setDescription("Durasi, misal: 1h, 12h, 3d").setRequired(true))
            .addIntegerOption((o) => o.setName("pemenang").setDescription("Jumlah pemenang (default 1)").setMinValue(1).setMaxValue(10))
            .addRoleOption((o) => o.setName("syarat_role").setDescription("Role syarat opsional"))
            .addStringOption((o) => o.setName("deskripsi").setDescription("Catatan tambahan").setMaxLength(300))
        )
        .addSubcommand((sub) =>
          sub
            .setName("undi")
            .setDescription("Akhiri & undi pemenang giveaway sekarang")
            .addStringOption((o) => o.setName("id").setDescription("ID giveaway (gw-...)").setRequired(true))
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const ro = getReadOnlyNotice(cfg, "giveaways");
        if (ro) {
          await interaction.reply({ content: ro, flags: MessageFlags.Ephemeral });
          return;
        }
        const member = interaction.member as GuildMember | null;
        if (!member?.permissions.has(PermissionFlagsBits.ManageGuild)) {
          await interaction.reply({ content: "Hanya admin/staff yang bisa membuat atau mengundi giveaway.", flags: MessageFlags.Ephemeral });
          return;
        }

        const sub = interaction.options.getSubcommand();
        if (sub === "undi") {
          const id = interaction.options.getString("id", true).trim();
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          await finalizeGiveaway(ctx, id);
          await interaction.editReply({ content: `✅ Giveaway \`${id}\` berhasil diundi!` });
          return;
        }

        const prize = interaction.options.getString("hadiah", true).trim();
        const durMs = parseDurationMs(interaction.options.getString("durasi", true));
        if (!durMs || durMs < 60_000) {
          await interaction.reply({ content: "Durasi minimal `1m`. Contoh: `30m`, `2h`, `3d`.", flags: MessageFlags.Ephemeral });
          return;
        }
        const winnersCount = interaction.options.getInteger("pemenang") ?? 1;
        const reqRole = interaction.options.getRole("syarat_role");
        const desc = interaction.options.getString("deskripsi") || "";
        const endsAt = new Date(Date.now() + durMs).toISOString();
        const boosterBonus = cfg.phase2.community.giveawayDefaultBonusBooster ?? 2;

        const gw = ctx.db.p2.createGiveaway({
          guildId: interaction.guild.id,
          channelId: interaction.channelId,
          hostId: interaction.user.id,
          prize,
          description: desc,
          winnersCount,
          requiredRoleId: reqRole?.id ?? null,
          boosterBonus,
          endsAt,
        });

        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`giveaway:join:${gw.id}`).setLabel("🎉 Ikut Giveaway (0)").setStyle(ButtonStyle.Primary)
        );
        await interaction.reply(
          buildV2Card({
            accentColor: 0xfbbf24,
            eyebrow: `${interaction.guild.name} · Fair-Play Giveaway`,
            title: `🎁 GIVEAWAY: ${prize}`,
            description:
              `${desc ? `${desc}\n\n` : ""}` +
              `🏆 **Pemenang:** ${winnersCount} orang\n` +
              `⏰ **Berakhir:** <t:${Math.floor(new Date(endsAt).getTime() / 1000)}:R>\n` +
              `💎 **Bonus Booster:** ${boosterBonus}x peluang masuk undian!\n` +
              (reqRole ? `🔒 **Syarat Role:** <@&${reqRole.id}>\n` : "") +
              `\nKlik tombol di bawah untuk ikut dalam 1 klik!`,
            components: [row],
            footer: `ID: ${gw.id} · Fair-Play Giveaway`,
          })
        );
      },
    },
  ],
  buttons: [
    {
      customId: "giveaway:join:",
      matchPrefix: true,
      moduleId: "giveaways",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const gwId = interaction.customId.split(":")[2];
        const gw = ctx.db.p2.getGiveaway(gwId);
        if (!gw || gw.status !== "active") {
          await interaction.reply({ content: "Giveaway ini sudah berakhir.", flags: MessageFlags.Ephemeral });
          return;
        }
        const member = (await interaction.guild.members.fetch(interaction.user.id).catch(() => null)) as GuildMember | null;
        if (gw.requiredRoleId && !member?.roles.cache.has(gw.requiredRoleId)) {
          await interaction.reply({
            content: `🔒 Kamu butuh role <@&${gw.requiredRoleId}> untuk ikut giveaway ini! Cek \`/rolehub\` atau \`/guide\` untuk cara mendapatkannya ya.`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        const weight = member?.premiumSince ? gw.boosterBonus : 1;
        const res = ctx.db.p2.joinGiveaway(gwId, interaction.user.id, weight);
        if (!res.joined) {
          await interaction.reply({ content: "✅ Kamu sudah terdaftar dalam giveaway ini! Semoga beruntung 🍀", flags: MessageFlags.Ephemeral });
          return;
        }
        // Update Components V2 container with new participant counter
        const updatedRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`giveaway:join:${gw.id}`).setLabel(`🎉 Ikut Giveaway (${res.totalEntries})`).setStyle(ButtonStyle.Primary)
        );
        await interaction.message
          .edit(
            buildV2Update({
              accentColor: 0xfbbf24,
              eyebrow: `${interaction.guild.name} · Fair-Play Giveaway`,
              title: `🎁 GIVEAWAY: ${gw.prize}`,
              description:
                `${gw.description ? `${gw.description}\n\n` : ""}` +
                `🏆 **Pemenang:** ${gw.winnersCount} orang\n` +
                `⏰ **Berakhir:** <t:${Math.floor(new Date(gw.endsAt).getTime() / 1000)}:R>\n` +
                `💎 **Bonus Booster:** ${gw.boosterBonus}x peluang masuk undian!\n` +
                (gw.requiredRoleId ? `🔒 **Syarat Role:** <@&${gw.requiredRoleId}>\n` : "") +
                `\nKlik tombol di bawah untuk ikut dalam 1 klik!`,
              components: [updatedRow],
              footer: `ID: ${gw.id} · Fair-Play Giveaway`,
            })
          )
          .catch(() => null);
        await interaction.reply({
          content:
            weight > 1
              ? `🎉 Kamu resmi terdaftar dengan **${weight}x peluang (Bonus Booster)**! Total peserta: **${res.totalEntries}**.`
              : `🎉 Kamu resmi terdaftar di giveaway **${gw.prize}**! Total peserta: **${res.totalEntries}**.`,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    {
      customId: "giveaway:claim:",
      matchPrefix: true,
      moduleId: "giveaways",
      async execute(interaction, ctx) {
        const gwId = interaction.customId.split(":")[2];
        const ok = ctx.db.p2.claimGiveawayPrize(gwId, interaction.user.id);
        if (!ok) {
          await interaction.reply({ content: "Tombol ini khusus untuk pemenang giveaway ya!", flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.reply({
          content: `🎉 <@${interaction.user.id}> telah mengonfirmasi **Klaim Hadiah**! Tim staff akan segera menghubungi kamu.`,
        });
      },
    },
  ],
};
