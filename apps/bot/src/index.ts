import path from "node:path";
import { loadEnv } from "./config/env.js";
import { MerraDatabase } from "./core/database.js";
import { LiveEventBus } from "./core/event-bus.js";
import { MerraBot } from "./core/client.js";
import { createLogger } from "./core/logger.js";
import { registerFontFile } from "./core/font-registry.js";
import { modules } from "./modules/index.js";
import { startWebServer, type WebServerHandle } from "./web/server.js";

async function main() {
  const logger = createLogger("Main");
  const env = loadEnv();
  const db = new MerraDatabase(env.dataDir);
  const eventsBus = new LiveEventBus();

  // Register any previously uploaded custom .ttf/.otf fonts into @napi-rs/canvas
  for (const fontAsset of db.listAllFontAssets()) {
    registerFontFile(path.join(env.uploadsDir, fontAsset.filename), fontAsset.name, logger);
  }

  let webHandle: WebServerHandle | null = null;

  const bot = new MerraBot({
    env,
    db,
    eventsBus,
    modules,
    broadcastConfigUpdate: (guildId) => {
      webHandle?.broadcastConfigUpdate(guildId);
    },
  });

  webHandle = startWebServer({ env, db, bot, eventsBus });

  // Global process resilience guards for 24/7 multi-tenant uptime
  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled Promise Rejection (recovered):", reason);
  });
  process.on("uncaughtException", (err) => {
    logger.error("Uncaught Exception (recovered):", err);
  });

  await bot.start();

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down Project Merra cleanly...`);
    await bot.stop();
    if (webHandle) await webHandle.close();
    db.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("[Project Merra] Fatal startup error:", err);
  process.exit(1);
});
