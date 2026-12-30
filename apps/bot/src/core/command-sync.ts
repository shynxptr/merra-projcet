import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { REST, Routes, type Client } from "discord.js";
import type { SlashCommandDefinition } from "./types.js";
import type { ScopedLogger } from "./logger.js";

export async function syncSlashCommands(opts: {
  client: Client;
  token: string;
  clientId: string;
  guildId?: string;
  dataDir: string;
  commands: SlashCommandDefinition[];
  logger: ScopedLogger;
  force?: boolean;
}): Promise<{ count: number; scope: string; skipped: boolean }> {
  const { token, clientId, guildId, dataDir, commands, logger, force } = opts;
  const body = commands.map((c) => c.data.toJSON());
  const scope = guildId ? `guild:${guildId}` : "global";
  const hash = crypto
    .createHash("sha256")
    .update(JSON.stringify({ scope, body }))
    .digest("hex");

  const cachePath = path.join(dataDir, ".command-sync.json");
  if (!force && fs.existsSync(cachePath)) {
    try {
      const prev = JSON.parse(fs.readFileSync(cachePath, "utf8")) as { hash?: string };
      if (prev.hash === hash) {
        logger.info(`Slash commands unchanged (${commands.length} commands, ${scope}) — skipped sync.`);
        return { count: commands.length, scope, skipped: true };
      }
    } catch {
      // ignore corrupted cache
    }
  }

  const rest = new REST({ version: "10" }).setToken(token);
  const route = guildId
    ? Routes.applicationGuildCommands(clientId, guildId)
    : Routes.applicationCommands(clientId);

  await rest.put(route, { body });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(cachePath, JSON.stringify({ scope, hash, updatedAt: new Date().toISOString() }, null, 2));
  logger.info(`Synced ${commands.length} slash commands (${scope}).`);
  return { count: commands.length, scope, skipped: false };
}
