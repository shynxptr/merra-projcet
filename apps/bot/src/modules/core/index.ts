import { MessageFlags, SlashCommandBuilder } from "discord.js";
import { defineModule } from "../../core/types.js";

export const coreModule = defineModule({
  id: "core",
  name: "Core",
  description: "Essential status and diagnostic commands for Project Merra.",
  commands: [
    {
      moduleId: "core",
      data: new SlashCommandBuilder()
        .setName("ping")
        .setDescription("Check Project Merra bot latency and dashboard status."),
      async execute(interaction, ctx) {
        const wsPing = Math.round(ctx.client.ws.ping);
        const cfg = interaction.guildId
          ? ctx.db.getGuildConfig(interaction.guildId, interaction.guild?.name)
          : null;
        const activeModules = cfg
          ? Object.values(cfg.modules).filter((m) => m.enabled).length
          : 0;

        await interaction.reply({
          content: `**Project Merra** is online · WebSocket: \`${wsPing}ms\` · Active Modules: \`${activeModules}\``,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],
});
