import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

export interface SavedMusicSession {
  guildId: string;
  voiceChannelId: string;
  volume: number;
  loopMode: "off" | "track" | "queue";
  autoplay: boolean;
  is247: boolean;
  filter: string;
  radioName: string;
  accentColor: string;
  tracks: Array<{ title: string; url: string }>;
  savedAt: string;
}

/**
 * Persists active music & 24/7 radio sessions to disk so queues survive bot restarts.
 */
export class MusicSessionStore {
  private readonly filePath: string;

  constructor(dataDir = path.resolve(process.cwd(), "data")) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, "music-sessions.json");
  }

  async saveAll(sessions: SavedMusicSession[]): Promise<void> {
    const tmp = `${this.filePath}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(sessions, null, 2), "utf8");
    await fsp.rename(tmp, this.filePath);
  }

  async loadAll(): Promise<SavedMusicSession[]> {
    try {
      const raw = await fsp.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
}
