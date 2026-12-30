import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../../../..");

dotenv.config({ path: path.join(rootDir, ".env") });

export interface AppEnv {
  discordToken: string;
  discordClientId: string;
  discordClientSecret: string;
  discordGuildId: string;
  port: number;
  publicUrl: string;
  corsOrigin: string;
  jwtSecret: string;
  ownerIds: string[];
  devBypassAuth: boolean;
  dataDir: string;
  uploadsDir: string;
  webDistDir: string;
}

export function loadEnv(): AppEnv {
  const dataDir = path.resolve(rootDir, process.env.DATA_DIR || "data");
  return {
    discordToken: (process.env.DISCORD_TOKEN || "").trim(),
    discordClientId: (process.env.DISCORD_CLIENT_ID || "").trim(),
    discordClientSecret: (process.env.DISCORD_CLIENT_SECRET || "").trim(),
    discordGuildId: (process.env.DISCORD_GUILD_ID || "").trim(),
    port: Number(process.env.PORT || 3000),
    publicUrl: (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/$/, ""),
    corsOrigin: (process.env.CORS_ORIGIN || "http://localhost:5173").replace(/\/$/, ""),
    jwtSecret: process.env.JWT_SECRET || "project-merra-dev-secret-change-me",
    ownerIds: (process.env.OWNER_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    devBypassAuth: process.env.DEV_BYPASS_AUTH === "true",
    dataDir,
    uploadsDir: path.join(dataDir, "uploads"),
    webDistDir: path.resolve(rootDir, "apps/web/dist"),
  };
}
