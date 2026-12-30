export interface LiveEventEntry {
  id: string;
  guildId: string;
  level: "info" | "warn" | "error" | "success";
  source: string;
  message: string;
  timestamp: string;
}

export class LiveEventBus {
  private readonly history = new Map<string, LiveEventEntry[]>();
  private listener: ((entry: LiveEventEntry) => void) | null = null;
  private readonly maxPerGuild = 100;

  setListener(fn: (entry: LiveEventEntry) => void): void {
    this.listener = fn;
  }

  emit(
    guildId: string,
    level: LiveEventEntry["level"],
    source: string,
    message: string
  ): LiveEventEntry {
    const entry: LiveEventEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      guildId,
      level,
      source,
      message,
      timestamp: new Date().toISOString(),
    };
    const list = this.history.get(guildId) ?? [];
    list.unshift(entry);
    if (list.length > this.maxPerGuild) list.length = this.maxPerGuild;
    this.history.set(guildId, list);
    this.listener?.(entry);
    return entry;
  }

  list(guildId: string): LiveEventEntry[] {
    return this.history.get(guildId) ?? [];
  }

  clear(guildId: string): void {
    this.history.set(guildId, []);
  }
}
