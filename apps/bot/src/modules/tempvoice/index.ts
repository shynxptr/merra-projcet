import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  Events,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  type GuildMember,
  type VoiceChannel,
} from "discord.js";
import type { GuildConfig } from "@merra/shared";
import type { BotContext, MerraModule } from "../../core/types.js";

const pendingDeletions = new Map<string, NodeJS.Timeout>();
const createCooldowns = new Map<string, number>();
const inFlightJoins = new Set<string>();
const renameTimestamps = new Map<string, number[]>();

const TV_BUTTONS = [
  { key: "name", label: "Name", emoji: "✏️" },
  { key: "limit", label: "Limit", emoji: "👥" },
  { key: "privacy", label: "Privacy", emoji: "🔒" },
  { key: "waiting_room", label: "Waiting", emoji: "🚪" },
  { key: "chat", label: "Chat", emoji: "💬" },
  { key: "trust", label: "Trust", emoji: "✅" },
  { key: "untrust", label: "Untrust", emoji: "❎" },
  { key: "invite", label: "Invite", emoji: "📨" },
  { key: "kick", label: "Kick", emoji: "👢" },
  { key: "region", label: "Region", emoji: "🌐" },
  { key: "block", label: "Block", emoji: "🚫" },
  { key: "unblock", label: "Unblock", emoji: "🔓" },
  { key: "claim", label: "Claim", emoji: "👑" },
  { key: "transfer", label: "Transfer", emoji: "🤝" },
  { key: "delete", label: "Delete", emoji: "🗑️" },
] as const;

export function isTempVoiceOccupied(
  channel: VoiceChannel,
  config: GuildConfig,
  selfBotId?: string
): boolean {
  if (!channel || channel.members.size === 0) return false;
  const tvCfg = config.phase3.tempvoice;
  if (tvCfg.allowAnyBotStay) return true;
  const stayIds = new Set<string>(tvCfg.stayBotIds);
  if (selfBotId) stayIds.add(selfBotId);
  return channel.members.some((m) => !m.user.bot || stayIds.has(m.id));
}

export function checkRenameRateLimit(channelId: string): { allowed: boolean; retryAfterSeconds: number } {
  const windowMs = 10 * 60 * 1000;
  const now = Date.now();
  const recent = (renameTimestamps.get(channelId) ?? []).filter((ts) => now - ts < windowMs);
  renameTimestamps.set(channelId, recent);
  if (recent.length >= 2) {
    return { allowed: false, retryAfterSeconds: Math.ceil((windowMs - (now - recent[0])) / 1000) };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

function recordRename(channelId: string): void {
  const windowMs = 10 * 60 * 1000;
  const now = Date.now();
  const recent = (renameTimestamps.get(channelId) ?? []).filter((ts) => now - ts < windowMs);
  recent.push(now);
  renameTimestamps.set(channelId, recent);
}

function cancelDeletion(channelId: string): void {
  const t = pendingDeletions.get(channelId);
  if (t) {
    clearTimeout(t);
    pendingDeletions.delete(channelId);
  }
}

async function ensureStayBotsPermissions(channel: VoiceChannel, config: GuildConfig, selfBotId?: string): Promise<void> {
  const stayIds = new Set<string>(config.phase3.tempvoice.stayBotIds);
  if (selfBotId) stayIds.add(selfBotId);
  for (const botId of stayIds) {
    await channel.permissionOverwrites
      .edit(botId, { ViewChannel: true, Connect: true, Speak: true })
      .catch(() => null);
  }
}

export function buildTempVoiceInterfacePayload(config: GuildConfig) {
  const tvCfg = config.phase3.tempvoice;
  const embed = new EmbedBuilder()
    .setColor(Number.parseInt(config.brand.primaryColor.replace("#", ""), 16) || 0x7c83fd)
    .setTitle(tvCfg.panelTitle)
    .setDescription(tvCfg.panelDescription)
    .setFooter({ text: `${config.brand.serverName} · 15-Button TempVoice + AFK/Music Keep-Alive` });

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  for (let i = 0; i < TV_BUTTONS.length; i += 5) {
    const chunk = TV_BUTTONS.slice(i, i + 5);
    rows.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        chunk.map((b) =>
          new ButtonBuilder()
            .setCustomId(`tv:btn:${b.key}`)
            .setLabel(b.label)
            .setEmoji(b.emoji)
            .setStyle(b.key === "delete" ? ButtonStyle.Danger : ButtonStyle.Secondary)
        )
      )
    );
  }
  return { embeds: [embed], components: rows };
}

function scheduleRoomDeletion(ctx: BotContext, channel: VoiceChannel, config: GuildConfig): void {
  cancelDeletion(channel.id);
  const graceMs = Math.max(0, config.phase3.tempvoice.emptyGraceSeconds) * 1000;
  const timer = setTimeout(async () => {
    pendingDeletions.delete(channel.id);
    const fresh = (await channel.guild.channels.fetch(channel.id).catch(() => null)) as VoiceChannel | null;
    if (!fresh) {
      ctx.db.p3.deleteTempVoice(channel.id);
      return;
    }
    const latestCfg = ctx.db.getGuildConfig(channel.guild.id, channel.guild.name);
    if (isTempVoiceOccupied(fresh, latestCfg, ctx.client.user?.id)) return;

    const rec = ctx.db.p3.getTempVoice(channel.id);
    if (rec?.waitingRoomId) {
      const wr = await channel.guild.channels.fetch(rec.waitingRoomId).catch(() => null);
      if (wr) await wr.delete("TempVoice main room closed").catch(() => null);
    }
    await fresh.delete("TempVoice empty grace expired").catch(() => null);
    ctx.db.p3.deleteTempVoice(channel.id);
  }, graceMs);
  pendingDeletions.set(channel.id, timer);
}

export const tempvoiceModule: MerraModule = {
  id: "tempvoice",
  name: "TempVoice 15-Button & Keep-Alive",
  description: "Join-to-Create voice rooms dengan 15 kontrol tombol, Waiting Room, AFK/Music Bot Keep-Alive & Grace Period.",
  onShutdown() {
    for (const timer of pendingDeletions.values()) clearTimeout(timer);
    pendingDeletions.clear();
  },
  events: [
    {
      name: Events.VoiceStateUpdate,
      moduleId: "tempvoice",
      async execute(ctx, oldState, newState) {
        const guild = newState.guild || oldState.guild;
        if (!guild) return;
        const cfg = ctx.db.getGuildConfig(guild.id, guild.name);
        const tvCfg = cfg.phase3.tempvoice;

        // 1. Member joined a Join-to-Create Hub
        if (newState.channelId && newState.channelId !== oldState.channelId && newState.member && !newState.member.user.bot) {
          const hub = tvCfg.hubs.find((h) => h.joinChannelId === newState.channelId);
          if (hub) {
            const key = `${guild.id}:${newState.member.id}`;
            const now = Date.now();
            if (inFlightJoins.has(key) || (createCooldowns.get(key) ?? 0) > now) return;
            inFlightJoins.add(key);
            createCooldowns.set(key, now + tvCfg.createCooldownSeconds * 1000);
            try {
              const roomName = hub.nameTemplate
                .replace("{username}", newState.member.displayName)
                .replace("{user}", newState.member.user.username)
                .slice(0, 95);
              const created = (await guild.channels.create({
                name: roomName,
                type: ChannelType.GuildVoice,
                parent: hub.categoryId || newState.channel?.parentId || undefined,
                userLimit: hub.defaultUserLimit,
                permissionOverwrites: [
                  {
                    id: newState.member.id,
                    allow: [
                      PermissionFlagsBits.ViewChannel,
                      PermissionFlagsBits.Connect,
                      PermissionFlagsBits.Speak,
                      PermissionFlagsBits.MoveMembers,
                      PermissionFlagsBits.MuteMembers,
                      PermissionFlagsBits.DeafenMembers,
                    ],
                  },
                ],
                reason: `TempVoice room created for ${newState.member.user.tag}`,
              })) as VoiceChannel;

              await ensureStayBotsPermissions(created, cfg, ctx.client.user?.id);
              ctx.db.p3.upsertTempVoice({
                channelId: created.id,
                guildId: guild.id,
                hubId: hub.id,
                ownerId: newState.member.id,
              });
              await newState.member.voice.setChannel(created).catch(() => null);
            } finally {
              inFlightJoins.delete(key);
            }
            return;
          }

          // Cancel pending deletion if someone joined an active TempVoice room
          const joinedRec = ctx.db.p3.getTempVoice(newState.channelId);
          if (joinedRec) cancelDeletion(newState.channelId);

          // Check Waiting Room knock!
          const wrOwnerRec = ctx.db.p3.getTempVoiceByWaitingRoom(newState.channelId);
          if (wrOwnerRec) {
            const mainCh = guild.channels.cache.get(wrOwnerRec.channelId) as VoiceChannel | undefined;
            if (mainCh?.isTextBased()) {
              const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
                new ButtonBuilder()
                  .setCustomId(`tv:wr_allow:${wrOwnerRec.channelId}:${newState.member.id}`)
                  .setLabel("✅ Izinkan Masuk")
                  .setStyle(ButtonStyle.Success),
                new ButtonBuilder()
                  .setCustomId(`tv:wr_deny:${wrOwnerRec.channelId}:${newState.member.id}`)
                  .setLabel("❌ Tolak")
                  .setStyle(ButtonStyle.Danger)
              );
              await mainCh
                .send({
                  content: `🚪 <@${wrOwnerRec.ownerId}>, <@${newState.member.id}> sedang menunggu di **Waiting Room**!`,
                  components: [row],
                })
                .catch(() => null);
            }
          }
        }

        // 2. Member left a TempVoice room → check occupancy + grace period
        if (oldState.channelId && oldState.channelId !== newState.channelId) {
          const leftRec = ctx.db.p3.getTempVoice(oldState.channelId);
          if (leftRec) {
            const leftCh = guild.channels.cache.get(oldState.channelId) as VoiceChannel | undefined;
            if (leftCh && !isTempVoiceOccupied(leftCh, cfg, ctx.client.user?.id)) {
              scheduleRoomDeletion(ctx, leftCh, cfg);
            }
          }
        }
      },
    },
  ],
  commands: [
    {
      moduleId: "tempvoice",
      data: new SlashCommandBuilder()
        .setName("tempvoice")
        .setDescription("🔊 Setup hub Join-to-Create TempVoice, kirim panel 15 tombol, & kelola whitelist bot AFK")
        .addSubcommand((sub) =>
          sub
            .setName("setup")
            .setDescription("Tambah hub Join-to-Create dan kirim panel 15 tombol ke channel ini")
            .addChannelOption((o) =>
              o.setName("join_channel").setDescription("Voice channel Join-to-Create").addChannelTypes(ChannelType.GuildVoice).setRequired(true)
            )
            .addChannelOption((o) =>
              o.setName("kategori").setDescription("Kategori tujuan room baru").addChannelTypes(ChannelType.GuildCategory).setRequired(false)
            )
            .addStringOption((o) => o.setName("template_nama").setDescription("Template nama room (misal: 🔊 {username}'s Room)").setRequired(false))
        )
        .addSubcommand((sub) => sub.setName("panel").setDescription("Kirim ulang panel 15 tombol TempVoice ke channel ini"))
        .addSubcommand((sub) =>
          sub
            .setName("afk_bot")
            .setDescription("Tambah/hapus bot musik atau AFK dari whitelist penjaga room")
            .addUserOption((o) => o.setName("bot").setDescription("Pilih bot penjaga").setRequired(true))
            .addStringOption((o) =>
              o
                .setName("aksi")
                .setDescription("Tambah atau hapus")
                .addChoices({ name: "➕ Tambah ke Whitelist", value: "add" }, { name: "➖ Hapus dari Whitelist", value: "remove" })
                .setRequired(true)
            )
        ),
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const member = interaction.member as GuildMember | null;
        if (!member?.permissions.has(PermissionFlagsBits.ManageChannels)) {
          await interaction.reply({ content: "Hanya admin/staff (Manage Channels) yang bisa mengatur TempVoice.", flags: MessageFlags.Ephemeral });
          return;
        }
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);
        const sub = interaction.options.getSubcommand();

        if (sub === "panel") {
          await interaction.reply(buildTempVoiceInterfacePayload(cfg));
          return;
        }

        if (sub === "afk_bot") {
          const targetBot = interaction.options.getUser("bot", true);
          const aksi = interaction.options.getString("aksi", true);
          const set = new Set(cfg.phase3.tempvoice.stayBotIds);
          if (aksi === "add") set.add(targetBot.id);
          else set.delete(targetBot.id);
          const updated = ctx.db.saveGuildConfig({
            ...cfg,
            phase3: {
              ...cfg.phase3,
              tempvoice: { ...cfg.phase3.tempvoice, stayBotIds: Array.from(set) },
            },
          });
          ctx.broadcastConfigUpdate(interaction.guild.id);
          await interaction.reply({
            content:
              aksi === "add"
                ? `🛡️ <@${targetBot.id}> ditambahkan ke whitelist **AFK/Music Bot Keep-Alive**! Total: ${updated.phase3.tempvoice.stayBotIds.length} bot.`
                : `✅ <@${targetBot.id}> dihapus dari whitelist AFK/Music Bot.`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        // setup hub
        const joinCh = interaction.options.getChannel("join_channel", true);
        const catCh = interaction.options.getChannel("kategori");
        const tpl = interaction.options.getString("template_nama") || "🔊 {username}'s Room";
        const hubs = cfg.phase3.tempvoice.hubs.filter((h) => h.joinChannelId !== joinCh.id);
        hubs.push({
          id: `hub-${joinCh.id.slice(-6)}`,
          joinChannelId: joinCh.id,
          categoryId: catCh?.id || "",
          interfaceChannelId: interaction.channelId,
          nameTemplate: tpl,
          defaultUserLimit: 0,
          defaultBitrate: 64000,
        });
        const updated = ctx.db.saveGuildConfig({
          ...cfg,
          phase3: { ...cfg.phase3, tempvoice: { ...cfg.phase3.tempvoice, hubs } },
        });
        ctx.broadcastConfigUpdate(interaction.guild.id);
        await interaction.reply(buildTempVoiceInterfacePayload(updated));
      },
    },
  ],
  buttons: [
    {
      customId: "tv:btn:",
      matchPrefix: true,
      moduleId: "tempvoice",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const action = interaction.customId.split(":")[2];
        const member = (await interaction.guild.members.fetch(interaction.user.id).catch(() => null)) as GuildMember | null;
        const vc = member?.voice.channel as VoiceChannel | null;
        if (!vc) {
          await interaction.reply({ content: "🔊 Masuk dulu ke room TempVoice kamu untuk menggunakan tombol ini!", flags: MessageFlags.Ephemeral });
          return;
        }
        const rec = ctx.db.p3.getTempVoice(vc.id);
        if (!rec) {
          await interaction.reply({ content: "Channel voice tempat kamu berada bukan room TempVoice.", flags: MessageFlags.Ephemeral });
          return;
        }
        const cfg = ctx.db.getGuildConfig(interaction.guild.id, interaction.guild.name);

        // Claim ownership if owner left
        if (action === "claim") {
          if (vc.members.has(rec.ownerId)) {
            await interaction.reply({ content: `Pemilik room (<@${rec.ownerId}>) masih berada di dalam voice!`, flags: MessageFlags.Ephemeral });
            return;
          }
          ctx.db.p3.upsertTempVoice({ ...rec, ownerId: interaction.user.id });
          await vc.permissionOverwrites.edit(interaction.user.id, { ViewChannel: true, Connect: true, Speak: true, MoveMembers: true }).catch(() => null);
          await interaction.reply({ content: `👑 Kamu sekarang menjadi pemilik resmi room **${vc.name}**!`, flags: MessageFlags.Ephemeral });
          return;
        }

        if (rec.ownerId !== interaction.user.id && !member?.permissions.has(PermissionFlagsBits.ManageChannels)) {
          await interaction.reply({ content: `🔒 Hanya pemilik room (<@${rec.ownerId}>) yang bisa mengubah pengaturan ini.`, flags: MessageFlags.Ephemeral });
          return;
        }

        if (action === "name") {
          const rl = checkRenameRateLimit(vc.id);
          if (!rl.allowed) {
            await interaction.reply({
              content: `⏳ Batas rename Discord tercapai (2x/10 menit). Coba lagi dalam **${rl.retryAfterSeconds} detik**.`,
              flags: MessageFlags.Ephemeral,
            });
            return;
          }
          const modal = new ModalBuilder()
            .setCustomId(`tv:modal_name:${vc.id}`)
            .setTitle("✏️ Ubah Nama Room")
            .addComponents(
              new ActionRowBuilder<TextInputBuilder>().addComponents(
                new TextInputBuilder().setCustomId("room_name").setLabel("Nama Room Baru").setStyle(TextInputStyle.Short).setValue(vc.name).setMaxLength(80).setRequired(true)
              )
            );
          await interaction.showModal(modal);
          return;
        }

        if (action === "limit") {
          const modal = new ModalBuilder()
            .setCustomId(`tv:modal_limit:${vc.id}`)
            .setTitle("👥 Atur Batas Member")
            .addComponents(
              new ActionRowBuilder<TextInputBuilder>().addComponents(
                new TextInputBuilder().setCustomId("room_limit").setLabel("Batas Member (0 = tanpa batas, maks 99)").setStyle(TextInputStyle.Short).setValue(String(vc.userLimit)).setRequired(true)
              )
            );
          await interaction.showModal(modal);
          return;
        }

        if (action === "privacy") {
          const nextLocked = !rec.locked;
          await vc.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: nextLocked ? false : null }).catch(() => null);
          await ensureStayBotsPermissions(vc, cfg, ctx.client.user?.id);
          ctx.db.p3.upsertTempVoice({ ...rec, locked: nextLocked });
          await interaction.reply({
            content: nextLocked ? "🔒 Room berhasil **dikunci** (bot AFK/Musik whitelist tetap bisa masuk)." : "🔓 Room berhasil **dibuka kembali** untuk semua member.",
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (action === "waiting_room") {
          if (rec.waitingRoomId) {
            const wr = await interaction.guild.channels.fetch(rec.waitingRoomId).catch(() => null);
            if (wr) await wr.delete("Owner disabled waiting room").catch(() => null);
            ctx.db.p3.upsertTempVoice({ ...rec, waitingRoomId: null });
            await interaction.reply({ content: "🚪 Waiting Room telah dinonaktifkan & dihapus.", flags: MessageFlags.Ephemeral });
          } else {
            const wr = await interaction.guild.channels.create({
              name: `🚪 Waiting · ${vc.name}`.slice(0, 95),
              type: ChannelType.GuildVoice,
              parent: vc.parentId || undefined,
              reason: "TempVoice Waiting Room",
            });
            ctx.db.p3.upsertTempVoice({ ...rec, waitingRoomId: wr.id, locked: true });
            await vc.permissionOverwrites.edit(interaction.guild.roles.everyone, { Connect: false }).catch(() => null);
            await ensureStayBotsPermissions(vc, cfg, ctx.client.user?.id);
            await interaction.reply({
              content: `🚪 **Waiting Room** (<#${wr.id}>) aktif & room utama dikunci! Kamu akan dapat tombol Izinkan/Tolak saat ada yang masuk.`,
              flags: MessageFlags.Ephemeral,
            });
          }
          return;
        }

        if (action === "chat") {
          await interaction.reply({ content: `💬 Ruang chat voice kamu tersedia langsung di <#${vc.id}>!`, flags: MessageFlags.Ephemeral });
          return;
        }

        if (action === "invite") {
          const inv = await vc.createInvite({ maxAge: 3600, maxUses: 10 }).catch(() => null);
          await interaction.reply({
            content: inv ? `📨 Link undangan langsung ke roommu (berlaku 1 jam): ${inv.url}` : "Gagal membuat link undangan.",
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (action === "region") {
          const nextRegion = vc.rtcRegion === "singapore" ? null : "singapore";
          await vc.setRTCRegion(nextRegion).catch(() => null);
          await interaction.reply({
            content: `🌐 Region voice diubah ke **${nextRegion ? "Singapore" : "Automatic"}**!`,
            flags: MessageFlags.Ephemeral,
          });
          return;
        }

        if (action === "delete") {
          if (rec.waitingRoomId) {
            const wr = await interaction.guild.channels.fetch(rec.waitingRoomId).catch(() => null);
            if (wr) await wr.delete("Owner deleted TempVoice").catch(() => null);
          }
          ctx.db.p3.deleteTempVoice(vc.id);
          await interaction.reply({ content: "🗑️ Room voice dihapus!", flags: MessageFlags.Ephemeral });
          await vc.delete("Owner requested deletion").catch(() => null);
          return;
        }

        // User picker actions: trust, untrust, kick, block, unblock, transfer
        if (["trust", "untrust", "kick", "block", "unblock", "transfer"].includes(action)) {
          const row = new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
            new UserSelectMenuBuilder()
              .setCustomId(`tv:user:${action}:${vc.id}`)
              .setPlaceholder(`Pilih member untuk ${action.toUpperCase()}...`)
              .setMinValues(1)
              .setMaxValues(1)
          );
          await interaction.reply({ content: `Pilih member untuk aksi **${action.toUpperCase()}**:`, components: [row], flags: MessageFlags.Ephemeral });
        }
      },
    },
    {
      customId: "tv:wr_",
      matchPrefix: true,
      moduleId: "tempvoice",
      async execute(interaction, ctx) {
        if (!interaction.guild) return;
        const [, kind, vcId, targetId] = interaction.customId.split(":");
        const rec = ctx.db.p3.getTempVoice(vcId);
        if (!rec || rec.ownerId !== interaction.user.id) {
          await interaction.reply({ content: "Hanya pemilik room yang bisa menyetujui.", flags: MessageFlags.Ephemeral });
          return;
        }
        const vc = interaction.guild.channels.cache.get(vcId) as VoiceChannel | undefined;
        const target = await interaction.guild.members.fetch(targetId).catch(() => null);
        if (kind === "wr_allow" && vc && target) {
          await vc.permissionOverwrites.edit(targetId, { ViewChannel: true, Connect: true }).catch(() => null);
          await target.voice.setChannel(vc).catch(() => null);
          await interaction.update({ content: `✅ <@${targetId}> diizinkan masuk ke **${vc.name}**!`, components: [] });
        } else {
          if (target?.voice.channelId === rec.waitingRoomId) await target.voice.disconnect().catch(() => null);
          await interaction.update({ content: `❌ Permintaan masuk <@${targetId}> ditolak.`, components: [] });
        }
      },
    },
  ],
  selectMenus: [
    {
      customId: "tv:user:",
      matchPrefix: true,
      moduleId: "tempvoice",
      async execute(interaction, ctx) {
        if (!interaction.guild || !interaction.isUserSelectMenu()) return;
        const [, , action, vcId] = interaction.customId.split(":");
        const targetId = interaction.values[0];
        const rec = ctx.db.p3.getTempVoice(vcId);
        const vc = interaction.guild.channels.cache.get(vcId) as VoiceChannel | undefined;
        if (!rec || !vc) {
          await interaction.update({ content: "Room sudah tidak aktif.", components: [] });
          return;
        }
        const target = await interaction.guild.members.fetch(targetId).catch(() => null);

        if (action === "trust") {
          await vc.permissionOverwrites.edit(targetId, { ViewChannel: true, Connect: true, Speak: true }).catch(() => null);
          ctx.db.p3.upsertTempVoice({ ...rec, trusted: Array.from(new Set([...rec.trusted, targetId])) });
          await interaction.update({ content: `✅ <@${targetId}> ditambahkan ke daftar **Trusted**!`, components: [] });
        } else if (action === "untrust") {
          await vc.permissionOverwrites.delete(targetId).catch(() => null);
          ctx.db.p3.upsertTempVoice({ ...rec, trusted: rec.trusted.filter((x) => x !== targetId) });
          await interaction.update({ content: `❎ <@${targetId}> dihapus dari daftar Trusted.`, components: [] });
        } else if (action === "kick") {
          if (target?.voice.channelId === vc.id) await target.voice.disconnect("TempVoice owner kick").catch(() => null);
          await interaction.update({ content: `👢 <@${targetId}> dikeluarkan dari room.`, components: [] });
        } else if (action === "block") {
          await vc.permissionOverwrites.edit(targetId, { Connect: false, ViewChannel: false }).catch(() => null);
          if (target?.voice.channelId === vc.id) await target.voice.disconnect("TempVoice owner block").catch(() => null);
          ctx.db.p3.upsertTempVoice({ ...rec, blocked: Array.from(new Set([...rec.blocked, targetId])) });
          await interaction.update({ content: `🚫 <@${targetId}> diblokir dari room ini.`, components: [] });
        } else if (action === "unblock") {
          await vc.permissionOverwrites.delete(targetId).catch(() => null);
          ctx.db.p3.upsertTempVoice({ ...rec, blocked: rec.blocked.filter((x) => x !== targetId) });
          await interaction.update({ content: `🔓 Blokir <@${targetId}> dicabut.`, components: [] });
        } else if (action === "transfer") {
          ctx.db.p3.upsertTempVoice({ ...rec, ownerId: targetId });
          await vc.permissionOverwrites.edit(targetId, { ViewChannel: true, Connect: true, Speak: true, MoveMembers: true }).catch(() => null);
          await interaction.update({ content: `🤝 Kepemilikan room diserahkan ke <@${targetId}>!`, components: [] });
        }
      },
    },
  ],
  modals: [
    {
      customId: "tv:modal_",
      matchPrefix: true,
      moduleId: "tempvoice",
      async execute(interaction) {
        if (!interaction.guild) return;
        const [, kind, vcId] = interaction.customId.split(":");
        const vc = interaction.guild.channels.cache.get(vcId) as VoiceChannel | undefined;
        if (!vc) {
          await interaction.reply({ content: "Room sudah tidak aktif.", flags: MessageFlags.Ephemeral });
          return;
        }
        if (kind === "modal_name") {
          const name = interaction.fields.getTextInputValue("room_name").trim().slice(0, 80);
          await vc.setName(name).catch(() => null);
          recordRename(vc.id);
          await interaction.reply({ content: `✏️ Nama room diubah menjadi **${name}**!`, flags: MessageFlags.Ephemeral });
        } else if (kind === "modal_limit") {
          const lim = Math.min(99, Math.max(0, Number.parseInt(interaction.fields.getTextInputValue("room_limit"), 10) || 0));
          await vc.setUserLimit(lim).catch(() => null);
          await interaction.reply({
            content: lim === 0 ? "👥 Batas member dihapus (tanpa batas)." : `👥 Batas member diatur ke **${lim} orang**.`,
            flags: MessageFlags.Ephemeral,
          });
        }
      },
    },
  ],
};
