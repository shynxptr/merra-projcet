import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Events,
  GatewayIntentBits,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type GuildMember,
  type TextBasedChannel,
} from "discord.js";
import { createNeutralWelcomeTemplate } from "@merra/shared";
import { defineModule, type BotContext } from "../../core/types.js";
import { buildMessagePayload } from "../../core/message-renderer.js";
import { getPublicSlugUrl, safeSendMemberDM } from "../../core/phase2-helpers.js";

const recentJoinTimestamps = new Map<string, number>();

export function isRecentJoinForAntiDoublePing(guildId: string, userId: string, windowSeconds: number): boolean {
  const ts = recentJoinTimestamps.get(`${guildId}:${userId}`);
  if (!ts) return false;
  return Date.now() - ts < windowSeconds * 1000;
}

function buildMemberVariables(member: GuildMember, serverName: string) {
  const now = new Date();
  const createdMs = Date.now() - member.user.createdTimestamp;
  const createdDays = Math.floor(createdMs / (1000 * 60 * 60 * 24));
  const accountAge =
    createdDays >= 365
      ? `${Math.floor(createdDays / 365)} year(s) ago`
      : `${Math.max(1, createdDays)} day(s) ago`;

  return {
    user: `<@${member.id}>`,
    username: member.user.username,
    display_name: member.displayName,
    user_id: member.id,
    server_name: serverName,
    member_count: String(member.guild.memberCount),
    boost_count: String(member.guild.premiumSubscriptionCount ?? 0),
    boost_level: String(member.guild.premiumTier),
    date: now.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
    time: now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
    account_age: accountAge,
  };
}

async function sendWelcomeForMember(
  member: GuildMember,
  ctx: BotContext,
  overrideChannel?: TextBasedChannel
): Promise<boolean> {
  const config = ctx.db.getGuildConfig(member.guild.id, member.guild.name);
  const modCfg = config.modules["welcome"];
  if (!overrideChannel && !modCfg?.enabled) return false;

  const targetChannelId = overrideChannel?.id ?? modCfg?.channelIds?.welcome;
  if (!targetChannelId) return false;

  const channel = overrideChannel ?? (await member.guild.channels.fetch(targetChannelId).catch(() => null));
  if (!channel || !channel.isTextBased() || !("send" in channel)) return false;

  const template = config.templates["welcome.join"] ?? createNeutralWelcomeTemplate();
  const variables = buildMemberVariables(member, config.brand.serverName || member.guild.name);
  const avatarUrl = member.user.displayAvatarURL({ extension: "png", size: 256 });

  const payload = await buildMessagePayload({
    template,
    config,
    variables,
    avatarUrl,
    uploadsDir: ctx.env.uploadsDir,
    getAsset: (id) => ctx.db.getAsset(id),
  });

  await channel.send(payload);

  // Phase 2 Upgrades: Greet Button + Non-blocking Tour + Welcome Back Restore
  const wu = config.phase2.guide.welcomeUpgrades;
  const existingProfile = ctx.db.p2.db
    .prepare("SELECT user_id, saved_roles_json FROM member_profiles WHERE guild_id = ? AND user_id = ?")
    .get(member.guild.id, member.id) as { user_id: string; saved_roles_json: string } | undefined;

  const actionRow = new ActionRowBuilder<ButtonBuilder>();
  if (wu.greetButtonEnabled) {
    actionRow.addComponents(
      new ButtonBuilder()
        .setCustomId(`welcome:greet:${member.id}`)
        .setLabel(wu.greetButtonLabel || "👋 Sapa Member Baru")
        .setStyle(ButtonStyle.Secondary)
    );
  }
  actionRow.addComponents(
    new ButtonBuilder()
      .setCustomId("guide:tour:start")
      .setLabel("🌱 Baru di Sini?")
      .setStyle(ButtonStyle.Success)
  );
  if (wu.welcomeBackEnabled && existingProfile && !overrideChannel) {
    actionRow.addComponents(
      new ButtonBuilder()
        .setCustomId(`welcome:restore:${member.id}`)
        .setLabel("✨ Pulihkan Profil & Role Lamaku")
        .setStyle(ButtonStyle.Primary)
    );
  }

  if (actionRow.components.length > 0) {
    const introMsg =
      wu.welcomeBackEnabled && existingProfile && !overrideChannel
        ? wu.welcomeBackMessage.replace(/\{user\}/g, `<@${member.id}>`)
        : `Yuk sambut <@${member.id}>!`;
    await channel.send({ content: introMsg, components: [actionRow] }).catch(() => {});
  }

  return true;
}

export const welcomeModule = defineModule({
  id: "welcome",
  name: "Welcome & Goodbye",
  description: "Customizable welcome cards, optional DM welcome, Greet button, Anti-Double-Ping & Welcome Back Restore.",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  events: [
    {
      name: Events.GuildMemberAdd,
      moduleId: "welcome",
      async execute(ctx, member) {
        const config = ctx.db.getGuildConfig(member.guild.id, member.guild.name);
        const modCfg = config.modules["welcome"];
        if (!modCfg?.enabled) return;

        recentJoinTimestamps.set(`${member.guild.id}:${member.id}`, Date.now());

        // Optional Auto-Role on Join
        const autoRoleId = modCfg.roleIds?.autoRole;
        if (autoRoleId) {
          await member.roles.add(autoRoleId).catch((err: unknown) => {
            ctx.logger.warn(`Failed to assign autoRole ${autoRoleId} to ${member.id}:`, err);
          });
        }

        await sendWelcomeForMember(member, ctx);

        // Optional Private Welcome DM
        const wu = config.phase2.guide.welcomeUpgrades;
        if (wu.dmWelcomeEnabled) {
          const text = wu.dmWelcomeMessage
            .replace(/\{display_name\}/g, member.displayName)
            .replace(/\{server_name\}/g, config.brand.serverName || member.guild.name);
          const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setLabel("🌐 Buka Member Portal")
              .setStyle(ButtonStyle.Link)
              .setURL(getPublicSlugUrl(ctx.env.publicUrl, config))
          );
          await safeSendMemberDM({
            ctx,
            guildId: member.guild.id,
            userId: member.id,
            title: `Selamat Datang di ${config.brand.serverName || member.guild.name}!`,
            content: text,
            payload: { content: text, components: [row] },
          });
        }
      },
    },
    {
      name: Events.GuildMemberRemove,
      moduleId: "welcome",
      async execute(ctx, member) {
        if (member.partial) return;
        const config = ctx.db.getGuildConfig(member.guild.id, member.guild.name);

        // Save self-roles for Smart Welcome Back Restore
        const selfRoleIds = new Set<string>();
        for (const g of config.phase2.rolehub.groups) {
          for (const i of g.items) if (i.roleId) selfRoleIds.add(i.roleId);
        }
        const ownedSelfRoles = Array.from(member.roles.cache.keys()).filter((id) => selfRoleIds.has(String(id)));
        if (ownedSelfRoles.length > 0) {
          ctx.db.p2.db
            .prepare("UPDATE member_profiles SET saved_roles_json = ? WHERE guild_id = ? AND user_id = ?")
            .run(JSON.stringify(ownedSelfRoles), member.guild.id, member.id);
        }

        const modCfg = config.modules["welcome"];
        if (!modCfg?.enabled) return;

        const goodbyeChannelId = modCfg.channelIds?.goodbye;
        const goodbyeTemplate = config.templates["welcome.leave"];
        if (!goodbyeChannelId || !goodbyeTemplate) return;

        const channel = await member.guild.channels.fetch(goodbyeChannelId).catch(() => null);
        if (!channel || !channel.isTextBased() || !("send" in channel)) return;

        const variables = buildMemberVariables(member, config.brand.serverName || member.guild.name);
        const avatarUrl = member.user.displayAvatarURL({ extension: "png", size: 256 });
        const payload = await buildMessagePayload({
          template: goodbyeTemplate,
          config,
          variables,
          avatarUrl,
          uploadsDir: ctx.env.uploadsDir,
          getAsset: (id) => ctx.db.getAsset(id),
        });
        await channel.send(payload);
      },
    },
  ],
  buttons: [
    {
      customId: "welcome:greet:",
      matchPrefix: true,
      moduleId: "welcome",
      async execute(interaction) {
        const targetId = interaction.customId.slice("welcome:greet:".length);
        if (targetId === interaction.user.id) {
          await interaction.reply({ content: "Selamat datang ya! 🎉", flags: MessageFlags.Ephemeral });
          return;
        }
        const cheers = [
          `👋 <@${interaction.user.id}> menyapa hangat <@${targetId}> — selamat bergabung!`,
          `✨ <@${interaction.user.id}> bilang: *"Halo <@${targetId}>, semoga betah di sini ya!"*`,
          `🎉 <@${interaction.user.id}> melambai ramah ke <@${targetId}>!`,
        ];
        await interaction.reply(cheers[Math.floor(Math.random() * cheers.length)]);
      },
    },
    {
      customId: "welcome:restore:",
      matchPrefix: true,
      moduleId: "welcome",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const targetId = interaction.customId.slice("welcome:restore:".length);
        if (interaction.user.id !== targetId) {
          await interaction.reply({ content: "Tombol ini khusus untuk member yang baru kembali.", flags: MessageFlags.Ephemeral });
          return;
        }
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        if (!cfg.phase2.guide.welcomeUpgrades.welcomeBackAllowRoleRestore) {
          await interaction.reply({ content: "✨ Profil & badge lamamu sudah otomatis aktif kembali!", flags: MessageFlags.Ephemeral });
          return;
        }
        const row = ctx.db.p2.db
          .prepare("SELECT saved_roles_json FROM member_profiles WHERE guild_id = ? AND user_id = ?")
          .get(interaction.guild.id, targetId) as { saved_roles_json: string } | undefined;
        const savedRoles: string[] = row ? JSON.parse(row.saved_roles_json || "[]") : [];
        const member = await interaction.guild.members.fetch(targetId);
        let restored = 0;
        for (const rid of savedRoles) {
          if (interaction.guild.roles.cache.has(rid) && !member.roles.cache.has(rid)) {
            await member.roles.add(rid).catch(() => {});
            restored++;
          }
        }
        await interaction.reply({
          content: `✨ Selamat datang kembali! Profil, badge, dan **${restored} self-role lamamu** berhasil dipulihkan!`,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],
  commands: [
    {
      moduleId: "welcome",
      data: new SlashCommandBuilder()
        .setName("welcome")
        .setDescription("Test your fully customized Project Merra welcome card & message.")
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addSubcommand((sub) =>
          sub.setName("test").setDescription("Send a live preview of the welcome message in this channel.")
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.member || !interaction.channel) return;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        const member = await interaction.guild.members.fetch(interaction.user.id);
        await sendWelcomeForMember(member, ctx, interaction.channel);

        await interaction.editReply("Sent a live preview of your customized Welcome template!");
      },
    },
  ],
});
