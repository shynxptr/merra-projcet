import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  GatewayIntentBits,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  type Guild,
  type GuildMember,
} from "discord.js";
import type { GuildConfig, RoleHubGroup } from "@merra/shared";
import { defineModule, type BotContext } from "../../core/types.js";

function parseColor(hex: string): number {
  return Number.parseInt(hex.replace("#", ""), 16) || 0x7c83fd;
}

export function buildRoleHubPayload(config: GuildConfig, guild?: Guild | null) {
  const rh = config.phase2.rolehub;
  const embed = new EmbedBuilder()
    .setColor(parseColor(config.brand.primaryColor))
    .setTitle(`🎭 Role Hub — ${config.brand.serverName}`)
    .setDescription(
      "Pilih role minat, notifikasi, dan channel favoritmu secara mandiri di bawah ini. Kamu juga bisa jeda ping kapan saja dengan tombol **Snooze Ping**!"
    );

  const rows: ActionRowBuilder<any>[] = [];

  for (const group of rh.groups.slice(0, 3)) {
    const lines = group.items.map((item) => {
      const role = item.roleId && guild ? guild.roles.cache.get(item.roleId) : null;
      const countTxt = rh.showLiveMemberCount && role ? ` · **${role.members.size} member**` : "";
      const lockTxt = item.requiredRoleId
        ? ` 🔒 *(${item.requiredRoleHint || "Butuh role khusus"})*`
        : "";
      return `${item.rawEmoji || "✦"} **${item.label}**${countTxt}${lockTxt}${
        item.description ? ` — ${item.description}` : ""
      }`;
    });
    embed.addFields({
      name: `${group.title}`,
      value: lines.length > 0 ? lines.join("\n").slice(0, 1024) : "_Belum ada role dikonfigurasi._",
    });

    if (group.items.length > 0 && rows.length < 4) {
      if (group.mode === "buttons") {
        const btnRow = new ActionRowBuilder<ButtonBuilder>();
        for (const item of group.items.slice(0, 5)) {
          btnRow.addComponents(
            new ButtonBuilder()
              .setCustomId(`rolehub:btn:${group.id}:${item.id}`)
              .setLabel(`${item.requiredRoleId ? "🔒 " : ""}${item.label}`.slice(0, 80))
              .setStyle(ButtonStyle.Secondary)
          );
        }
        rows.push(btnRow);
      } else {
        const menu = new StringSelectMenuBuilder()
          .setCustomId(`rolehub:select:${group.id}`)
          .setPlaceholder(`Pilih ${group.title}...`)
          .setMinValues(0)
          .setMaxValues(group.mode === "single_select" ? 1 : Math.min(group.items.length, 25))
          .addOptions(
            group.items.slice(0, 25).map((item) => {
              const role = item.roleId && guild ? guild.roles.cache.get(item.roleId) : null;
              const countSuffix = rh.showLiveMemberCount && role ? ` (${role.members.size})` : "";
              return {
                label: `${item.requiredRoleId ? "🔒 " : ""}${item.label}${countSuffix}`.slice(0, 100),
                value: item.id,
                description: (
                  item.requiredRoleId
                    ? item.requiredRoleHint || "Memerlukan role khusus"
                    : item.description || "Klik untuk pasang/lepas role"
                ).slice(0, 100),
              };
            })
          );
        rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu));
      }
    }
  }

  if (rh.channelOptIns.length > 0 && rows.length < 4) {
    const optMenu = new StringSelectMenuBuilder()
      .setCustomId("rolehub:optin")
      .setPlaceholder("Atur Tampilan Serverku (Pilih Channel Minat)...")
      .setMinValues(0)
      .setMaxValues(Math.min(rh.channelOptIns.length, 25))
      .addOptions(
        rh.channelOptIns.slice(0, 25).map((o) => ({
          label: `${o.emoji} ${o.label}`.slice(0, 100),
          value: o.id,
          description: (o.description || "Tampilkan/sembunyikan channel minat").slice(0, 100),
        }))
      );
    rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(optMenu));
  }

  // Action row: My Roles + Ping Snooze
  const utilityRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("rolehub:myroles")
      .setLabel("📋 Role Saya")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("rolehub:snooze:12")
      .setLabel("🔕 Snooze Ping 12j")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId("rolehub:snooze:off")
      .setLabel("🔔 Aktifkan Ping")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId("rolehub:reset")
      .setLabel("🧹 Reset Self-Role")
      .setStyle(ButtonStyle.Danger)
  );
  rows.push(utilityRow);

  return { embeds: [embed], components: rows.slice(0, 5) };
}

function getAllSelfRoleIds(config: GuildConfig): Set<string> {
  const ids = new Set<string>();
  for (const g of config.phase2.rolehub.groups) {
    for (const i of g.items) if (i.roleId) ids.add(i.roleId);
  }
  for (const o of config.phase2.rolehub.channelOptIns) {
    if (o.roleId) ids.add(o.roleId);
  }
  return ids;
}

function getAllPingRoleIds(config: GuildConfig): string[] {
  const ids: string[] = [];
  for (const g of config.phase2.rolehub.groups) {
    for (const i of g.items) if (i.isPingRole && i.roleId) ids.push(i.roleId);
  }
  return ids;
}

export async function activatePingSnooze(
  member: GuildMember,
  config: GuildConfig,
  ctx: BotContext,
  hours: number | null
): Promise<string[]> {
  const pingRoleIds = getAllPingRoleIds(config);
  const ownedPingRoles = pingRoleIds.filter((id) => member.roles.cache.has(id));
  if (ownedPingRoles.length === 0) return [];

  for (const rid of ownedPingRoles) {
    await member.roles.remove(rid).catch(() => {});
  }
  const expiresAt = hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null;
  ctx.db.p2.setRoleSnooze(member.guild.id, member.id, ownedPingRoles, expiresAt);
  return ownedPingRoles;
}

export async function restorePingSnooze(member: GuildMember, ctx: BotContext): Promise<string[]> {
  const snooze = ctx.db.p2.getRoleSnooze(member.guild.id, member.id);
  if (!snooze || snooze.roleIds.length === 0) return [];
  for (const rid of snooze.roleIds) {
    await member.roles.add(rid).catch(() => {});
  }
  ctx.db.p2.clearRoleSnooze(member.guild.id, member.id);
  return snooze.roleIds;
}

let snoozeTimer: NodeJS.Timeout | null = null;

export const rolehubModule = defineModule({
  id: "rolehub",
  name: "Role Hub & Channel Opt-In",
  description: "Self-role panel with Single/Multi/Gate, live counts, Ping Snooze & Channel Opt-In.",
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  onInit(ctx) {
    if (snoozeTimer) clearInterval(snoozeTimer);
    snoozeTimer = setInterval(async () => {
      const expired = ctx.db.p2.listExpiredSnoozes(new Date().toISOString());
      for (const item of expired) {
        const guild = ctx.client.guilds.cache.get(item.guildId);
        if (!guild) continue;
        const member = await guild.members.fetch(item.userId).catch(() => null);
        if (member) {
          for (const rid of item.roleIds) {
            await member.roles.add(rid).catch(() => {});
          }
        }
        ctx.db.p2.clearRoleSnooze(item.guildId, item.userId);
      }
    }, 60_000);
  },
  onShutdown() {
    if (snoozeTimer) clearInterval(snoozeTimer);
  },
  commands: [
    {
      moduleId: "rolehub",
      data: new SlashCommandBuilder()
        .setName("rolehub")
        .setDescription("Kelola & akses panel self-role Role Hub.")
        .addSubcommand((sub) =>
          sub.setName("panel").setDescription("Pasang panel Role Hub interaktif di channel ini (Admin).")
        )
        .addSubcommand((sub) =>
          sub.setName("myroles").setDescription("Lihat ringkasan self-role yang sedang kamu pakai.")
        )
        .addSubcommand((sub) =>
          sub
            .setName("snooze")
            .setDescription("Jeda sementara ping role kamu.")
            .addIntegerOption((o) =>
              o
                .setName("jam")
                .setDescription("Durasi jeda ping dalam jam (0 = akhiri snooze sekarang)")
                .setMinValue(0)
                .setMaxValue(168)
                .setRequired(true)
            )
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.channel) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const sub = interaction.options.getSubcommand();

        if (sub === "panel") {
          if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
            await interaction.reply({ content: cfg.copywriting.noPermission, flags: MessageFlags.Ephemeral });
            return;
          }
          const payload = buildRoleHubPayload(cfg, interaction.guild);
          if ("send" in interaction.channel) {
            await interaction.channel.send(payload);
            await interaction.reply({ content: "✅ Panel Role Hub berhasil dipasang!", flags: MessageFlags.Ephemeral });
          }
          return;
        }

        const member = await interaction.guild.members.fetch(interaction.user.id);
        if (sub === "myroles") {
          const selfIds = getAllSelfRoleIds(cfg);
          const owned = Array.from(selfIds).filter((id) => member.roles.cache.has(id));
          const snooze = ctx.db.p2.getRoleSnooze(interaction.guild.id, member.id);
          await interaction.reply({
            content:
              `📋 **Role Pilihanmu Saat Ini (${owned.length})**\n` +
              (owned.length > 0 ? owned.map((id) => `• <@&${id}>`).join("\n") : "_Belum ada self-role aktif._") +
              (snooze
                ? `\n\n🔕 **Ping Snooze Aktif:** ${snooze.roleIds.length} role dijeda${
                    snooze.expiresAt ? ` hingga <t:${Math.floor(Date.parse(snooze.expiresAt) / 1000)}:R>` : ""
                  }.`
                : ""),
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (sub === "snooze") {
          const jam = interaction.options.getInteger("jam", true);
          if (jam === 0) {
            const restored = await restorePingSnooze(member, ctx);
            await interaction.reply({
              content:
                restored.length > 0
                  ? `🔔 Ping Snooze selesai! **${restored.length} role ping** dikembalikan.`
                  : "🔔 Kamu sedang tidak dalam mode Ping Snooze.",
              flags: MessageFlags.Ephemeral,
            });
          } else {
            const paused = await activatePingSnooze(member, cfg, ctx, jam);
            await interaction.reply({
              content:
                paused.length > 0
                  ? `🔕 **Ping Snooze aktif selama ${jam} jam!** (${paused.length} role ping dijeda sementara dan akan kembali otomatis).`
                  : "Kamu belum memiliki role ping yang bisa di-snooze.",
              flags: MessageFlags.Ephemeral,
            });
          }
        }
      },
    },
  ],
  selectMenus: [
    {
      customId: "rolehub:select:",
      matchPrefix: true,
      moduleId: "rolehub",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.isStringSelectMenu()) return;
        const groupId = interaction.customId.slice("rolehub:select:".length);
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const group: RoleHubGroup | undefined = cfg.phase2.rolehub.groups.find((g) => g.id === groupId);
        if (!group) {
          await interaction.reply({ content: "Grup role tidak ditemukan.", flags: MessageFlags.Ephemeral });
          return;
        }
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const selected = new Set(interaction.values);
        const added: string[] = [];
        const removed: string[] = [];
        const locked: string[] = [];

        for (const item of group.items) {
          if (!item.roleId) continue;
          const wants = selected.has(item.id);
          const has = member.roles.cache.has(item.roleId);
          if (wants && !has) {
            if (item.requiredRoleId && !member.roles.cache.has(item.requiredRoleId)) {
              locked.push(`🔒 **${item.label}**: ${item.requiredRoleHint || `Butuh role <@&${item.requiredRoleId}>`}`);
              continue;
            }
            await member.roles.add(item.roleId).catch(() => {});
            added.push(item.label);
          } else if (!wants && has) {
            await member.roles.remove(item.roleId).catch(() => {});
            removed.push(item.label);
          }
        }

        const lines: string[] = [];
        if (added.length) lines.push(`✅ Ditambahkan: **${added.join(", ")}**`);
        if (removed.length) lines.push(`➖ Dilepas: **${removed.join(", ")}**`);
        if (locked.length) lines.push(`\n${locked.join("\n")}`);
        if (lines.length === 0) lines.push("Tidak ada perubahan role.");

        await interaction.reply({ content: lines.join("\n"), flags: MessageFlags.Ephemeral });
      },
    },
    {
      customId: "rolehub:optin",
      moduleId: "rolehub",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.isStringSelectMenu()) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const selected = new Set(interaction.values);
        let changed = 0;

        for (const opt of cfg.phase2.rolehub.channelOptIns) {
          if (!opt.roleId) continue;
          const wants = selected.has(opt.id);
          const has = member.roles.cache.has(opt.roleId);
          if (wants && !has) {
            await member.roles.add(opt.roleId).catch(() => {});
            changed++;
          } else if (!wants && has) {
            await member.roles.remove(opt.roleId).catch(() => {});
            changed++;
          }
        }

        await interaction.reply({
          content:
            changed > 0
              ? `✨ Tampilan channel servermu diperbarui! (**${changed} perubahan** diterapkan).`
              : "Tampilan channel servermu sudah sesuai pilihan.",
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],
  buttons: [
    {
      customId: "rolehub:btn:",
      matchPrefix: true,
      moduleId: "rolehub",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const [, , groupId, itemId] = interaction.customId.split(":");
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const group = cfg.phase2.rolehub.groups.find((g) => g.id === groupId);
        const item = group?.items.find((i) => i.id === itemId);
        if (!group || !item || !item.roleId) {
          await interaction.reply({ content: "Role belum terhubung ke Discord Role ID.", flags: MessageFlags.Ephemeral });
          return;
        }
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const has = member.roles.cache.has(item.roleId);
        if (!has && item.requiredRoleId && !member.roles.cache.has(item.requiredRoleId)) {
          await interaction.reply({
            content: `🔒 Role **${item.label}** memerlukan syarat khusus: ${
              item.requiredRoleHint || `role <@&${item.requiredRoleId}>`
            }.`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        if (has) {
          await member.roles.remove(item.roleId).catch(() => {});
          await interaction.reply({ content: `➖ Role **${item.label}** dilepas.`, flags: MessageFlags.Ephemeral });
        } else {
          if (group.mode === "single_select") {
            for (const other of group.items) {
              if (other.roleId && other.id !== item.id && member.roles.cache.has(other.roleId)) {
                await member.roles.remove(other.roleId).catch(() => {});
              }
            }
          }
          await member.roles.add(item.roleId).catch(() => {});
          await interaction.reply({ content: `✅ Role **${item.label}** dipasang!`, flags: MessageFlags.Ephemeral });
        }
      },
    },
    {
      customId: "rolehub:myroles",
      moduleId: "rolehub",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const selfIds = getAllSelfRoleIds(cfg);
        const owned = Array.from(selfIds).filter((id) => member.roles.cache.has(id));
        await interaction.reply({
          content:
            `📋 **Self-Role Aktifmu (${owned.length})**\n` +
            (owned.length > 0 ? owned.map((id) => `• <@&${id}>`).join("\n") : "_Belum ada self-role aktif._"),
          flags: MessageFlags.Ephemeral,
        });
      },
    },
    {
      customId: "rolehub:snooze:",
      matchPrefix: true,
      moduleId: "rolehub",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const mode = interaction.customId.slice("rolehub:snooze:".length);
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const member = await interaction.guild.members.fetch(interaction.user.id);
        if (mode === "off") {
          const restored = await restorePingSnooze(member, ctx);
          await interaction.reply({
            content:
              restored.length > 0
                ? `🔔 Ping Snooze dimatikan — **${restored.length} role ping** dikembalikan!`
                : "🔔 Kamu sedang tidak dalam mode Ping Snooze.",
            flags: MessageFlags.Ephemeral,
          });
        } else {
          const hours = Math.max(1, Number(mode) || 12);
          const paused = await activatePingSnooze(member, cfg, ctx, hours);
          await interaction.reply({
            content:
              paused.length > 0
                ? `🔕 **Ping Snooze aktif ${hours} jam** (${paused.length} role ping dijeda sementara).`
                : "Kamu belum mengambil role ping apa pun.",
            flags: MessageFlags.Ephemeral,
          });
        }
      },
    },
    {
      customId: "rolehub:reset",
      moduleId: "rolehub",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const selfIds = getAllSelfRoleIds(cfg);
        let removed = 0;
        for (const id of selfIds) {
          if (member.roles.cache.has(id)) {
            await member.roles.remove(id).catch(() => {});
            removed++;
          }
        }
        ctx.db.p2.clearRoleSnooze(interaction.guild.id, member.id);
        await interaction.reply({
          content: `🧹 **${removed} self-role** berhasil dilepas.`,
          flags: MessageFlags.Ephemeral,
        });
      },
    },
  ],
});
