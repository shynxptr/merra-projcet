import type { Hono } from "hono";
import type { Server as SocketIOServer } from "socket.io";
import type { AppEnv } from "../../config/env.js";
import type { MerraDatabase } from "../../core/database.js";
import type { LiveEventBus } from "../../core/event-bus.js";
import type { MerraBot } from "../../core/client.js";
import type { ScopedLogger } from "../../core/logger.js";
import type { SessionUser } from "../auth.js";

export type AppHono = Hono<{ Variables: { user: SessionUser } }>;

export interface RouteDeps {
  env: AppEnv;
  db: MerraDatabase;
  bot: MerraBot;
  eventsBus: LiveEventBus;
  getIo: () => SocketIOServer | null;
  logger: ScopedLogger;
  isHttps: boolean;
}
