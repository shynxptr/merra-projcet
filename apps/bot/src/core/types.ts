import type {
  AnySelectMenuInteraction,
  AutocompleteInteraction,
  ButtonInteraction,
  ChatInputCommandInteraction,
  Client,
  ClientEvents,
  GatewayIntentBits,
  ModalSubmitInteraction,
  SlashCommandBuilder,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandsOnlyBuilder,
} from "discord.js";
import type { AppEnv } from "../config/env.js";
import type { MerraDatabase } from "./database.js";
import type { LiveEventBus } from "./event-bus.js";
import type { ScopedLogger } from "./logger.js";

export type AnySlashCommandBuilder =
  | SlashCommandBuilder
  | SlashCommandOptionsOnlyBuilder
  | SlashCommandSubcommandsOnlyBuilder;

export interface BotContext {
  client: Client;
  env: AppEnv;
  db: MerraDatabase;
  logger: ScopedLogger;
  eventsBus: LiveEventBus;
  broadcastConfigUpdate: (guildId: string) => void;
  refreshPresence: (guildId: string) => void;
}

export interface SlashCommandDefinition {
  data: AnySlashCommandBuilder;
  moduleId: string;
  execute: (interaction: ChatInputCommandInteraction, ctx: BotContext) => Promise<void>;
  autocomplete?: (interaction: AutocompleteInteraction, ctx: BotContext) => Promise<void>;
}

export interface ComponentHandler<TInteraction> {
  /** Exact customId or prefix when matchPrefix is true */
  customId: string;
  matchPrefix?: boolean;
  moduleId: string;
  execute: (interaction: TInteraction, ctx: BotContext) => Promise<void>;
}

export interface BotEventDefinition<K extends keyof ClientEvents = keyof ClientEvents> {
  name: K;
  once?: boolean;
  moduleId: string;
  execute: (ctx: BotContext, ...args: ClientEvents[K]) => Promise<void> | void;
}

export interface MerraModule {
  id: string;
  name: string;
  description: string;
  intents?: GatewayIntentBits[];
  commands?: SlashCommandDefinition[];
  buttons?: ComponentHandler<ButtonInteraction>[];
  selectMenus?: ComponentHandler<AnySelectMenuInteraction>[];
  modals?: ComponentHandler<ModalSubmitInteraction>[];
  events?: BotEventDefinition<any>[];
  onInit?: (ctx: BotContext) => Promise<void> | void;
  onShutdown?: () => Promise<void> | void;
}

export function defineModule(mod: MerraModule): MerraModule {
  return mod;
}
