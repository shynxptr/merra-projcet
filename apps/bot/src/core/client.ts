import {
  ActivityType,
  Client,
  Events,
  GatewayIntentBits,
  MessageFlags,
  type AnySelectMenuInteraction,
  type ButtonInteraction,
  type Interaction,
  type Message,
  type ModalSubmitInteraction,
} from "discord.js";
import {
  SAMPLE_VARIABLES,
  interpolateTemplate,
  type PresenceActivity,
} from "@merra/shared";
import { buildMessagePayload } from "./message-renderer.js";
import type { AppEnv } from "../config/env.js";
import type { MerraDatabase } from "./database.js";
import type { LiveEventBus } from "./event-bus.js";
import { createLogger, type ScopedLogger } from "./logger.js";
import type {
  BotContext,
  ComponentHandler,
  MerraModule,
  SlashCommandDefinition,
} from "./types.js";
import { syncSlashCommands } from "./command-sync.js";

function mapActivityType(type: PresenceActivity["type"]): ActivityType {
  switch (type) {
    case "playing":
      return ActivityType.Playing;
    case "listening":
      return ActivityType.Listening;
    case "competing":
      return ActivityType.Competing;
    case "custom":
      return ActivityType.Custom;
    default:
      return ActivityType.Watching;
  }
}

export class MerraBot {
  public readonly client: Client;
  public readonly logger: ScopedLogger;
  public readonly commands = new Map<string, SlashCommandDefinition>();
  public readonly buttons: ComponentHandler<ButtonInteraction>[] = [];
  public readonly selectMenus: ComponentHandler<AnySelectMenuInteraction>[] = [];
  public readonly modals: ComponentHandler<ModalSubmitInteraction>[] = [];
  public isOnline = false;
  private readonly modules: MerraModule[];
  private readonly ctx: BotContext;
  private presenceTimer: NodeJS.Timeout | null = null;
  private schedulerTimer: NodeJS.Timeout | null = null;
  private statsCounterTimer: NodeJS.Timeout | null = null;
  private presenceIndex = 0;
  private readonly responderCooldowns = new Map<string, number>();
  private readonly errorAlertCooldowns = new Map<string, number>();

  constructor(opts: {
    env: AppEnv;
    db: MerraDatabase;
    eventsBus: LiveEventBus;
    modules: MerraModule[];
    broadcastConfigUpdate: (guildId: string) => void;
  }) {
    this.logger = createLogger("Bot");
    this.modules = opts.modules;

    const intentSet = new Set<GatewayIntentBits>([
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildPresences,
      GatewayIntentBits.GuildInvites,
    ]);
    for (const mod of opts.modules) {
      for (const intent of mod.intents ?? []) {
        intentSet.add(intent);
      }
    }

    this.client = new Client({ intents: Array.from(intentSet) });
    this.ctx = {
      client: this.client,
      env: opts.env,
      db: opts.db,
      logger: this.logger,
      eventsBus: opts.eventsBus,
      broadcastConfigUpdate: opts.broadcastConfigUpdate,
      refreshPresence: (guildId: string) => this.applyPresence(guildId),
    };

    this.registerModules();
  }

  private registerModules(): void {
    for (const mod of this.modules) {
      for (const cmd of mod.commands ?? []) {
        this.commands.set(cmd.data.name, cmd);
      }
      if (mod.buttons) this.buttons.push(...mod.buttons);
      if (mod.selectMenus) this.selectMenus.push(...mod.selectMenus);
      if (mod.modals) this.modals.push(...mod.modals);

      for (const ev of mod.events ?? []) {
        const handler = async (...args: any[]) => {
          try {
            await ev.execute(this.ctx, ...args);
          } catch (err) {
            this.logger.error(`Error in event ${String(ev.name)} (${mod.id}):`, err);
          }
        };
        if (ev.once) this.client.once(ev.name, handler);
        else this.client.on(ev.name, handler);
      }
    }

    this.client.on(Events.InteractionCreate, (interaction) => {
      void this.handleInteraction(interaction);
    });

    this.client.on(Events.MessageCreate, (message) => {
      void this.handleCustomResponders(message);
    });

    // Multi-tenant SaaS Auto-Onboarding when bot joins or leaves a guild
    this.client.on(Events.GuildCreate, (guild) => {
      this.ctx.db.getGuildConfig(guild.id, guild.name);
      this.logger.info(`Joined new guild: ${guild.name} (${guild.id})`);
      this.ctx.eventsBus.emit(
        guild.id,
        "success",
        "Onboarding",
        `Project Merra joined "${guild.name}" (${guild.memberCount} members)`
      );
    });

    this.client.on(Events.GuildDelete, (guild) => {
      this.logger.info(`Removed from guild: ${guild.name || guild.id} (config preserved in DB)`);
    });

    this.client.once(Events.ClientReady, async (readyClient) => {
      this.isOnline = true;
      this.logger.info(
        `Logged in as ${readyClient.user.tag} (${readyClient.guilds.cache.size} guilds)`
      );

      for (const mod of this.modules) {
        if (mod.onInit) {
          await mod.onInit(this.ctx);
        }
      }

      const primaryGuildId =
        this.ctx.env.discordGuildId || readyClient.guilds.cache.first()?.id;
      if (primaryGuildId) {
        this.applyPresence(primaryGuildId);
      }

      // Lightweight 30s scheduler loop for Scheduled Announcements / Auto-Posts
      this.schedulerTimer = setInterval(() => {
        void this.runScheduledPosts();
      }, 30_000);

      // Safe 10-minute loop for Voice Channel Stats Counters (respects Discord rename rate limits)
      this.statsCounterTimer = setInterval(() => {
        for (const g of this.client.guilds.cache.values()) {
          void this.syncStatsCounters(g.id);
        }
      }, 10 * 60_000);

      if (this.ctx.env.discordToken && this.ctx.env.discordClientId) {
        try {
          await syncSlashCommands({
            client: this.client,
            token: this.ctx.env.discordToken,
            clientId: this.ctx.env.discordClientId,
            guildId: this.ctx.env.discordGuildId || undefined,
            dataDir: this.ctx.env.dataDir,
            commands: Array.from(this.commands.values()),
            logger: this.logger,
          });
        } catch (err) {
          this.logger.error("Failed to sync slash commands:", err);
        }
      }
    });
  }

  public applyPresence(guildId: string): void {
    if (!this.isOnline || !this.client.user) return;
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.statsCounterTimer) {
      clearInterval(this.statsCounterTimer);
      this.statsCounterTimer = null;
    }

    const pushStatus = () => {
      if (!this.client.user) return;
      const guild = this.client.guilds.cache.get(guildId) ?? this.client.guilds.cache.first();
      const cfg = this.ctx.db.getGuildConfig(guildId, guild?.name);
      const presence = cfg.presence;
      const list = presence.activities;
      const current = list.length > 0 ? list[this.presenceIndex % list.length] : null;
      this.presenceIndex += 1;

      const totalMembers = this.client.guilds.cache.reduce((sum, g) => sum + g.memberCount, 0);
      const vars = {
        server_name: cfg.brand.serverName || guild?.name || "Server",
        member_count: String(guild?.memberCount ?? totalMembers),
        guild_count: String(this.client.guilds.cache.size),
      };

      this.client.user.setPresence({
        status: presence.status,
        activities: current
          ? [
              {
                name: interpolateTemplate(current.text, vars),
                type: mapActivityType(current.type),
              },
            ]
          : [],
      });
    };

    pushStatus();
    const cfg = this.ctx.db.getGuildConfig(guildId);
    const intervalMs = Math.max(15, cfg.presence.rotateSeconds) * 1000;
    if (cfg.presence.activities.length > 1) {
      this.presenceTimer = setInterval(pushStatus, intervalMs);
    }
  }

  private findComponentHandler<T>(
    handlers: ComponentHandler<T>[],
    customId: string
  ): ComponentHandler<T> | undefined {
    return handlers.find((h) =>
      h.matchPrefix ? customId.startsWith(h.customId) : h.customId === customId
    );
  }

  private isModuleEnabled(guildId: string | null, guildName: string | undefined, moduleId: string): boolean {
    if (!guildId || moduleId === "core") return true;
    const cfg = this.ctx.db.getGuildConfig(guildId, guildName);
    const modCfg = cfg.modules[moduleId];
    return modCfg ? modCfg.enabled : true;
  }

  public async notifyOwnerError(guildId: string, source: string, errorMsg: string): Promise<void> {
    if (!this.isOnline) return;
    const key = `${guildId}:${source}`;
    const last = this.errorAlertCooldowns.get(key) ?? 0;
    if (Date.now() - last < 60_000) return;
    this.errorAlertCooldowns.set(key, Date.now());

    const cfg = this.ctx.db.getGuildConfig(guildId);
    const alert = cfg.errorAlert;
    if (!alert?.enabled) return;

    const text = `⚠️ **[Project Merra Alert — ${source}]**\n${errorMsg}`;
    if (alert.channelId) {
      const guild = this.client.guilds.cache.get(guildId);
      const ch = await guild?.channels.fetch(alert.channelId).catch(() => null);
      if (ch && ch.isTextBased() && "send" in ch) {
        await ch.send(text).catch(() => {});
      }
    }
    if (alert.dmOwner && this.ctx.env.ownerIds.length > 0) {
      const owner = await this.client.users.fetch(this.ctx.env.ownerIds[0]).catch(() => null);
      if (owner) await owner.send(text).catch(() => {});
    }
  }

  public async syncStatsCounters(guildId: string): Promise<number> {
    if (!this.isOnline) return 0;
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) return 0;
    const cfg = this.ctx.db.getGuildConfig(guildId, guild.name);
    let updated = 0;

    const vars = {
      ...(cfg.customVariables ?? {}),
      server_name: cfg.brand.serverName || guild.name,
      member_count: String(guild.memberCount),
      boost_count: String(guild.premiumSubscriptionCount ?? 0),
      boost_level: String(guild.premiumTier),
    };

    for (const counter of cfg.statsCounters ?? []) {
      if (!counter.enabled || !counter.channelId) continue;
      const ch = await guild.channels.fetch(counter.channelId).catch(() => null);
      if (!ch || !("setName" in ch)) continue;
      const nextName = interpolateTemplate(counter.format, vars).slice(0, 100);
      if (ch.name !== nextName) {
        await ch.setName(nextName).catch((err: unknown) => {
          this.logger.warn(`Failed to update stats counter ${counter.channelId}:`, err);
        });
        updated += 1;
      }
    }
    return updated;
  }

  public async runScheduledPostNow(guildId: string, scheduleId: string): Promise<string> {
    if (!this.isOnline) throw new Error("Bot is offline.");
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) throw new Error("Guild not found.");
    const cfg = this.ctx.db.getGuildConfig(guildId, guild.name);
    const post = (cfg.scheduledPosts ?? []).find((p) => p.id === scheduleId);
    if (!post) throw new Error("Scheduled post not found.");
    if (!post.channelId) throw new Error("No target channel configured.");
    const template = cfg.templates[post.templateId];
    if (!template) throw new Error("Template not found.");

    const channel = await guild.channels.fetch(post.channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !("send" in channel)) {
      throw new Error("Target channel is invalid.");
    }

    const nowDate = new Date();
    const payload = await buildMessagePayload({
      template,
      config: cfg,
      variables: {
        ...SAMPLE_VARIABLES,
        server_name: cfg.brand.serverName || guild.name,
        member_count: String(guild.memberCount),
        date: nowDate.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
        time: nowDate.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
      },
      uploadsDir: this.ctx.env.uploadsDir,
      getAsset: (id) => this.ctx.db.getAsset(id),
    });

    const sent = await channel.send(payload);
    post.lastRunAt = new Date().toISOString();
    this.ctx.db.saveGuildConfig(cfg);
    this.ctx.eventsBus.emit(guildId, "success", "Scheduler", `Manual Run Now: "${post.name}"`);
    return sent.id;
  }

  private async handleCustomResponders(message: Message): Promise<void> {
    if (message.author.bot || !message.guild) return;
    const cfg = this.ctx.db.getGuildConfig(message.guild.id, message.guild.name);
    if (!cfg.responders || cfg.responders.length === 0) return;

    const lower = message.content.trim().toLowerCase();
    if (!lower) return;

    const matched = cfg.responders.find((r) => {
      if (!r.enabled) return false;
      if (r.allowedChannelIds && r.allowedChannelIds.length > 0) {
        if (!r.allowedChannelIds.includes(message.channelId)) return false;
      }
      const trig = r.trigger.trim().toLowerCase();
      if (!trig) return false;
      if (r.matchMode === "exact") return lower === trig;
      if (r.matchMode === "starts_with") return lower.startsWith(trig);
      return lower.includes(trig);
    });
    if (!matched) return;

    // Per-user cooldown check
    const cdSec = matched.cooldownSeconds ?? 5;
    if (cdSec > 0) {
      const cdKey = `${matched.id}:${message.author.id}`;
      const prev = this.responderCooldowns.get(cdKey) ?? 0;
      if (Date.now() - prev < cdSec * 1000) return;
      this.responderCooldowns.set(cdKey, Date.now());
    }

    const template = cfg.templates[matched.templateId];
    if (!template) return;

    try {
      const now = new Date();
      const payload = await buildMessagePayload({
        template,
        config: cfg,
        variables: {
          ...SAMPLE_VARIABLES,
          user: `<@${message.author.id}>`,
          username: message.author.username,
          display_name: message.member?.displayName || message.author.username,
          user_id: message.author.id,
          server_name: cfg.brand.serverName || message.guild.name,
          member_count: String(message.guild.memberCount),
          date: now.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
          time: now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
        },
        avatarUrl: message.author.displayAvatarURL({ extension: "png", size: 256 }),
        uploadsDir: this.ctx.env.uploadsDir,
        getAsset: (id) => this.ctx.db.getAsset(id),
      });

      let sentMsg: Message | null = null;
      if (matched.replyToMessage) {
        sentMsg = await message.reply(payload);
      } else if ("send" in message.channel) {
        sentMsg = await message.channel.send(payload);
      }

      if (sentMsg && matched.autoDeleteSeconds && matched.autoDeleteSeconds > 0) {
        setTimeout(() => {
          void sentMsg?.delete().catch(() => {});
        }, matched.autoDeleteSeconds * 1000);
      }

      this.ctx.eventsBus.emit(
        message.guild.id,
        "info",
        "Responder",
        `Triggered "${matched.trigger}" by @${message.author.username}`
      );
    } catch (err) {
      const errMsg = (err as Error).message;
      this.logger.error(`Custom responder "${matched.name}" failed:`, err);
      this.ctx.eventsBus.emit(
        message.guild.id,
        "error",
        "Responder",
        `Failed "${matched.name}": ${errMsg}`
      );
      void this.notifyOwnerError(message.guild.id, "Responder", errMsg);
    }
  }

  private async runScheduledPosts(): Promise<void> {
    if (!this.isOnline) return;
    const now = Date.now();

    for (const guild of this.client.guilds.cache.values()) {
      const cfg = this.ctx.db.getGuildConfig(guild.id, guild.name);
      let changed = false;

      for (const post of cfg.scheduledPosts ?? []) {
        if (!post.enabled || !post.channelId) continue;
        const template = cfg.templates[post.templateId];
        if (!template) continue;

        let due = false;
        if (post.scheduleType === "once") {
          if (!post.lastRunAt && post.runAt && Date.parse(post.runAt) <= now) {
            due = true;
          }
        } else {
          const lastMs = post.lastRunAt ? Date.parse(post.lastRunAt) : 0;
          if (now - lastMs >= post.intervalMinutes * 60_000) {
            due = true;
          }
        }

        if (!due) continue;

        try {
          const channel = await guild.channels.fetch(post.channelId).catch(() => null);
          if (!channel || !channel.isTextBased() || !("send" in channel)) continue;
          const nowDate = new Date();
          const payload = await buildMessagePayload({
            template,
            config: cfg,
            variables: {
              ...SAMPLE_VARIABLES,
              server_name: cfg.brand.serverName || guild.name,
              member_count: String(guild.memberCount),
              date: nowDate.toLocaleDateString("en-US", {
                month: "long",
                day: "numeric",
                year: "numeric",
              }),
              time: nowDate.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }),
            },
            uploadsDir: this.ctx.env.uploadsDir,
            getAsset: (id) => this.ctx.db.getAsset(id),
          });
          await channel.send(payload);
          post.lastRunAt = new Date().toISOString();
          if (post.scheduleType === "once") post.enabled = false;
          changed = true;
          this.ctx.eventsBus.emit(
            guild.id,
            "success",
            "Scheduler",
            `Sent scheduled post "${post.name}" to #${channel.id}`
          );
        } catch (err) {
          this.logger.error(`Scheduled post "${post.name}" failed:`, err);
          this.ctx.eventsBus.emit(
            guild.id,
            "error",
            "Scheduler",
            `Scheduled post "${post.name}" failed: ${(err as Error).message}`
          );
        }
      }

      if (changed) {
        this.ctx.db.saveGuildConfig(cfg);
        this.ctx.broadcastConfigUpdate(guild.id);
      }
    }
  }

  private getCopy(guildId: string | null, guildName: string | undefined, key: "moduleDisabled" | "genericError", moduleName?: string): string {
    const cfg = guildId ? this.ctx.db.getGuildConfig(guildId, guildName) : null;
    const raw =
      cfg?.copywriting?.[key] ??
      (key === "moduleDisabled"
        ? "Module **{module}** is currently disabled in the dashboard."
        : "Something went wrong while processing that action.");
    return interpolateTemplate(raw, { module: moduleName });
  }

  private async handleInteraction(interaction: Interaction): Promise<void> {
    try {
      if (interaction.isAutocomplete()) {
        const cmd = this.commands.get(interaction.commandName);
        if (cmd?.autocomplete) {
          await cmd.autocomplete(interaction, this.ctx);
        }
        return;
      }

      if (interaction.isChatInputCommand()) {
        const cmd = this.commands.get(interaction.commandName);
        if (!cmd) return;
        if (!this.isModuleEnabled(interaction.guildId, interaction.guild?.name, cmd.moduleId)) {
          await interaction.reply({
            content: this.getCopy(interaction.guildId, interaction.guild?.name, "moduleDisabled", cmd.moduleId),
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        await cmd.execute(interaction, this.ctx);
        if (interaction.guildId) {
          this.ctx.eventsBus.emit(
            interaction.guildId,
            "info",
            "Command",
            `/${interaction.commandName} used by @${interaction.user.username}`
          );
        }
        return;
      }

      if (interaction.isButton()) {
        const handler = this.findComponentHandler(this.buttons, interaction.customId);
        if (!handler) return;
        if (!this.isModuleEnabled(interaction.guildId, interaction.guild?.name, handler.moduleId)) {
          await interaction.reply({
            content: this.getCopy(interaction.guildId, interaction.guild?.name, "moduleDisabled", handler.moduleId),
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        await handler.execute(interaction, this.ctx);
        return;
      }

      if (interaction.isAnySelectMenu()) {
        const handler = this.findComponentHandler(this.selectMenus, interaction.customId);
        if (!handler) return;
        if (!this.isModuleEnabled(interaction.guildId, interaction.guild?.name, handler.moduleId)) {
          await interaction.reply({
            content: this.getCopy(interaction.guildId, interaction.guild?.name, "moduleDisabled", handler.moduleId),
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        await handler.execute(interaction, this.ctx);
        return;
      }

      if (interaction.isModalSubmit()) {
        const handler = this.findComponentHandler(this.modals, interaction.customId);
        if (!handler) return;
        if (!this.isModuleEnabled(interaction.guildId, interaction.guild?.name, handler.moduleId)) {
          await interaction.reply({
            content: this.getCopy(interaction.guildId, interaction.guild?.name, "moduleDisabled", handler.moduleId),
            flags: MessageFlags.Ephemeral,
          });
          return;
        }
        await handler.execute(interaction, this.ctx);
      }
    } catch (err) {
      this.logger.error("Interaction handler failed:", err);
      const msg = this.getCopy(interaction.guildId, interaction.guild?.name, "genericError");
      if (interaction.isRepliable()) {
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral }).catch(() => {});
        } else {
          await interaction.reply({ content: msg, flags: MessageFlags.Ephemeral }).catch(() => {});
        }
      }
    }
  }

  public listCommands(): Array<{ name: string; description: string; moduleId: string }> {
    return Array.from(this.commands.values()).map((c) => {
      const json = c.data.toJSON();
      return {
        name: json.name,
        description: json.description,
        moduleId: c.moduleId,
      };
    });
  }

  public async forceSyncCommands(guildId?: string): Promise<{ count: number; scope: string }> {
    if (!this.ctx.env.discordToken || !this.ctx.env.discordClientId) {
      throw new Error("DISCORD_TOKEN and DISCORD_CLIENT_ID must be set in .env.");
    }
    const res = await syncSlashCommands({
      client: this.client,
      token: this.ctx.env.discordToken,
      clientId: this.ctx.env.discordClientId,
      guildId: guildId || this.ctx.env.discordGuildId || undefined,
      dataDir: this.ctx.env.dataDir,
      commands: Array.from(this.commands.values()),
      logger: this.logger,
      force: true,
    });
    return { count: res.count, scope: res.scope };
  }

  async start(): Promise<void> {
    if (!this.ctx.env.discordToken || this.ctx.env.discordToken === "your_bot_token_here") {
      this.logger.warn(
        "DISCORD_TOKEN is not set. Running in Studio-Only Mode (Web Dashboard is active; set DISCORD_TOKEN in .env to connect the bot)."
      );
      return;
    }
    await this.client.login(this.ctx.env.discordToken);
  }

  async stop(): Promise<void> {
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.statsCounterTimer) {
      clearInterval(this.statsCounterTimer);
      this.statsCounterTimer = null;
    }
    for (const mod of this.modules) {
      if (mod.onShutdown) {
        await mod.onShutdown();
      }
    }
    this.client.destroy();
    this.isOnline = false;
  }
}
