import {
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
    date: now.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    }),
    time: now.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    }),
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
  return true;
}

export const welcomeModule = defineModule({
  id: "welcome",
  name: "Welcome & Goodbye",
  description: "Fully customizable Components V2 & PNG/GIF Canvas welcome messages.",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  events: [
    {
      name: Events.GuildMemberAdd,
      moduleId: "welcome",
      async execute(ctx, member) {
        const config = ctx.db.getGuildConfig(member.guild.id, member.guild.name);
        const modCfg = config.modules["welcome"];
        if (!modCfg?.enabled) return;

        // Optional Auto-Role on Join
        const autoRoleId = modCfg.roleIds?.autoRole;
        if (autoRoleId) {
          await member.roles.add(autoRoleId).catch((err: unknown) => {
            ctx.logger.warn(`Failed to assign autoRole ${autoRoleId} to ${member.id}:`, err);
          });
        }

        await sendWelcomeForMember(member, ctx);
      },
    },
    {
      name: Events.GuildMemberRemove,
      moduleId: "welcome",
      async execute(ctx, member) {
        if (member.partial) return;
        const config = ctx.db.getGuildConfig(member.guild.id, member.guild.name);
        const modCfg = config.modules["welcome"];
        if (!modCfg?.enabled) return;

        const goodbyeChannelId = modCfg.channelIds?.goodbye;
        const goodbyeTemplate = config.templates["welcome.leave"];
        if (!goodbyeChannelId || !goodbyeTemplate) return;

        const channel = await member.guild.channels.fetch(goodbyeChannelId).catch(() => null);
        if (!channel || !channel.isTextBased() || !("send" in channel)) return;

        const variables = buildMemberVariables(
          member,
          config.brand.serverName || member.guild.name
        );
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
