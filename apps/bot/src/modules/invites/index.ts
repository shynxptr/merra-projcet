import {
  Events,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type Guild,
  type GuildMember,
  type TextBasedChannel,
} from "discord.js";
import type { BotContext, MerraModule } from "../../core/types.js";
import { buildV2Card } from "../../core/v2-ui.js";

const inviteCache = new Map<string, Map<string, { uses: number; inviterId: string | null }>>();

async function syncGuildInvites(guild: Guild): Promise<void> {
  try {
    const invites = await guild.invites.fetch();
    const map = new Map<string, { uses: number; inviterId: string | null }>();
    for (const inv of invites.values()) {
      map.set(inv.code, { uses: inv.uses ?? 0, inviterId: inv.inviterId ?? null });
    }
    inviteCache.set(guild.id, map);
  } catch {
    // Missing ManageGuild permission — skip gracefully
  }
}

export const invitesModule: MerraModule = {
  id: "invite_tracker",
  name: "Invite Tracker & Growth Analytics",
  description:
    "Track invite codes, campaign sources, fake/leave detection, milestone rewards & modern Components V2 leaderboard.",

  async onInit(ctx: BotContext) {
    ctx.client.on(Events.ClientReady, async () => {
      for (const guild of ctx.client.guilds.cache.values()) {
        await syncGuildInvites(guild);
      }
    });

    ctx.client.on(Events.InviteCreate, (inv) => {
      if (!inv.guild || !("id" in inv.guild)) return;
      const map = inviteCache.get(inv.guild.id) ?? new Map();
      map.set(inv.code, { uses: inv.uses ?? 0, inviterId: inv.inviterId ?? null });
      inviteCache.set(inv.guild.id, map);
    });

    ctx.client.on(Events.InviteDelete, (inv) => {
      if (!inv.guild || !("id" in inv.guild)) return;
      inviteCache.get(inv.guild.id)?.delete(inv.code);
    });

    ctx.client.on(Events.GuildMemberAdd, async (member) => {
      if (member.user.bot) return;
      const cfg = ctx.db.getGuildConfig(member.guild.id);
      if (!cfg.modules.invite_tracker?.enabled) return;
      const invCfg = cfg.phase4.invites;

      const before = inviteCache.get(member.guild.id) ?? new Map();
      let inviterId: string | null = null;
      let inviteCode: string | null = null;

      try {
        const after = await member.guild.invites.fetch();
        const nextMap = new Map<string, { uses: number; inviterId: string | null }>();
        for (const inv of after.values()) {
          const prevUses = before.get(inv.code)?.uses ?? 0;
          const curUses = inv.uses ?? 0;
          nextMap.set(inv.code, { uses: curUses, inviterId: inv.inviterId ?? null });
          if (curUses > prevUses && !inviteCode) {
            inviteCode = inv.code;
            inviterId = inv.inviterId ?? null;
          }
        }
        inviteCache.set(member.guild.id, nextMap);
      } catch {
        // ignore if no permission
      }

      if (!inviteCode && member.guild.vanityURLCode) {
        inviteCode = member.guild.vanityURLCode;
      }

      const accountAgeDays = Math.floor((Date.now() - member.user.createdTimestamp) / 86_400_000);
      const isFake = invCfg.fakeAccountAgeDays > 0 && accountAgeDays < invCfg.fakeAccountAgeDays;

      ctx.db.p4ops.recordInviteJoin({
        guildId: member.guild.id,
        memberId: member.id,
        inviterId,
        inviteCode,
        isFake,
      });

      // Check Milestone Rewards for inviter
      if (inviterId && !isFake) {
        const stats = ctx.db.p4ops.getInviteStats(member.guild.id, inviterId);
        const hit = invCfg.milestones.find((m) => m.invites === stats.total);
        if (hit) {
          if (hit.roleId) {
            const inviterMember = await member.guild.members.fetch(inviterId).catch(() => null);
            if (inviterMember) await inviterMember.roles.add(hit.roleId).catch(() => {});
          }
          if (hit.levelPoints > 0) {
            ctx.db.p3.adjustLevelPoints(member.guild.id, inviterId, hit.levelPoints);
          }
        }
      }

      if (invCfg.logChannelId) {
        const ch = await member.guild.channels.fetch(invCfg.logChannelId).catch(() => null);
        if (ch && ch.isTextBased() && "send" in ch) {
          const campaign = inviteCode
            ? invCfg.campaigns.find((c) => c.code.toLowerCase() === inviteCode!.toLowerCase())
            : null;
          const inviterStats = inviterId ? ctx.db.p4ops.getInviteStats(member.guild.id, inviterId) : null;
          await (ch as TextBasedChannel & { send: Function })
            .send(
              buildV2Card({
                accentColor: isFake ? 0xf59e0b : 0x10b981,
                eyebrow: `${cfg.brand.serverName} · Invite Tracker`,
                title: `📥 ${member.user.username} Bergabung`,
                thumbnailUrl: member.user.displayAvatarURL({ extension: "png", size: 128 }),
                description:
                  (inviterId
                    ? `Diundang oleh <@${inviterId}> (**${inviterStats?.total ?? 0} total invites**)`
                    : "Sumber undangan tidak diketahui / Vanity URL") +
                  (inviteCode ? `\n• **Kode:** \`${inviteCode}\`` : "") +
                  (campaign ? ` · **Campaign:** \`${campaign.source} — ${campaign.label}\`` : "") +
                  (isFake ? `\n⚠️ **Akun Baru (${accountAgeDays} hari)** — ditandai *Fake*` : ""),
              })
            )
            .catch(() => {});
        }
      }
    });

    ctx.client.on(Events.GuildMemberRemove, (member) => {
      if (member.user.bot) return;
      const cfg = ctx.db.getGuildConfig(member.guild.id);
      if (!cfg.modules.invite_tracker?.enabled) return;
      ctx.db.p4ops.recordInviteLeave(member.guild.id, member.id);
    });
  },

  commands: [
    {
      moduleId: "invite_tracker",
      data: new SlashCommandBuilder()
        .setName("invites")
        .setDescription("📨 Cek statistik invite (Regular, Left, Fake, Bonus) & progress reward")
        .addUserOption((o) => o.setName("member").setDescription("Pilih member (opsional)").setRequired(false)),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const target = interaction.options.getUser("member") ?? interaction.user;
        const stats = ctx.db.p4ops.getInviteStats(interaction.guild.id, target.id);
        const nextMilestone = [...cfg.phase4.invites.milestones]
          .sort((a, b) => a.invites - b.invites)
          .find((m) => m.invites > stats.total);

        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Invite Profile`,
            title: `📨 ${target.username}`,
            thumbnailUrl: target.displayAvatarURL({ extension: "png", size: 256 }),
            description:
              `**Total Invite Valid:** \`${stats.total}\`\n\n` +
              `• ✅ Regular: **${stats.regular}**\n` +
              `• 🚪 Left: **${stats.left}**\n` +
              `• ⚠️ Fake: **${stats.fake}**\n` +
              `• 🎁 Bonus: **${stats.bonus}**` +
              (nextMilestone
                ? `\n\n🎯 **Target Reward Berikutnya:** **${nextMilestone.label}** (${stats.total}/${nextMilestone.invites})`
                : ""),
          })
        );
      },
    },
    {
      moduleId: "invite_tracker",
      data: new SlashCommandBuilder()
        .setName("invite-leaderboard")
        .setDescription("🏆 Lihat Leaderboard Invite & Sumber Campaign server ini"),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id);
        const top = ctx.db.p4ops.listInviteLeaderboard(interaction.guild.id, 10);
        const camps = ctx.db.p4ops.getCampaignBreakdown(interaction.guild.id).slice(0, 5);

        const topLines = top.length
          ? top.map(
              (u, i) =>
                `**#${i + 1}** <@${u.userId}> — **${u.total}** *(✅ ${u.regular} · 🚪 ${u.left} · ⚠️ ${u.fake} · 🎁 ${u.bonus})*`
            )
          : ["Belum ada data invite tercatat."];

        const campLines = camps.map((c) => {
          const meta = cfg.phase4.invites.campaigns.find(
            (x) => x.code.toLowerCase() === c.code.toLowerCase()
          );
          return `• \`${c.code}\`${meta ? ` (${meta.source} — ${meta.label})` : ""}: **${c.active} aktif** / ${c.joins} join`;
        });

        await interaction.reply(
          buildV2Card({
            accentColor: cfg.brand.primaryColor,
            eyebrow: `${cfg.brand.serverName} · Growth & Invites`,
            title: "🏆 Invite Leaderboard",
            description: topLines.join("\n"),
            fields: campLines.length
              ? [{ name: "📣 Top Sumber & Campaign Invite", value: campLines.join("\n") }]
              : [],
          })
        );
      },
    },
    {
      moduleId: "invite_tracker",
      data: new SlashCommandBuilder()
        .setName("invite-bonus")
        .setDescription("🎁 Tambah/kurangi bonus invite untuk member (Admin)")
        .addUserOption((o) => o.setName("member").setDescription("Member target").setRequired(true))
        .addIntegerOption((o) => o.setName("jumlah").setDescription("Jumlah bonus (+ / -)").setRequired(true)),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member) return;
        if (!(interaction.member as GuildMember).permissions.has(PermissionFlagsBits.ManageGuild)) {
          await interaction.reply({ content: "❌ Khusus Admin.", ephemeral: true });
          return;
        }
        const target = interaction.options.getUser("member", true);
        const delta = interaction.options.getInteger("jumlah", true);
        const newBonus = ctx.db.p4ops.adjustInviteBonus(interaction.guild.id, target.id, delta);
        const stats = ctx.db.p4ops.getInviteStats(interaction.guild.id, target.id);
        await interaction.reply({
          content: `🎁 Bonus invite <@${target.id}> diperbarui (${delta >= 0 ? `+${delta}` : delta}). Bonus saat ini: **${newBonus}** · Total Invite: **${stats.total}**.`,
          ephemeral: true,
        });
      },
    },
  ],
};
