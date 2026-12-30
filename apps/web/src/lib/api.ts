import type {
  CardDesign,
  EmojiSlotDefinition,
  GuildConfig,
  ModuleCatalogItem,
  UploadedAsset,
} from "@merra/shared";

export interface RuntimeStatus {
  name: string;
  botOnline: boolean;
  botTag: string | null;
  pingMs: number | null;
  guildCount: number;
  memoryMb: number;
  uptimeSeconds: number;
  oauthConfigured: boolean;
  devBypassAuth: boolean;
  catalog: ModuleCatalogItem[];
  emojiSlots: EmojiSlotDefinition[];
}

export interface GuildSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  memberCount: number;
  live: boolean;
}

export interface DiscordMeta {
  live: boolean;
  channels: Array<{
    id: string;
    name: string;
    type: number;
    availableTags?: Array<{ id: string; name: string }>;
  }>;
  roles: Array<{ id: string; name: string; color: string }>;
  emojis: Array<{ id: string; name: string; animated: boolean; value: string; url: string }>;
}

export interface LiveEventEntry {
  id: string;
  guildId: string;
  level: "info" | "warn" | "error" | "success";
  source: string;
  message: string;
  timestamp: string;
}

export interface SessionUser {
  id: string;
  username: string;
  globalName?: string;
  avatarUrl?: string;
  role: "owner" | "admin" | "designer" | "member";
}

export interface DiagnosticsReport {
  checks: Array<{ key: string; label: string; ok: boolean; detail: string }>;
  guildLive: boolean;
  permissions: Array<{ name: string; ok: boolean }>;
  commands: Array<{ name: string; description: string; moduleId: string }>;
}

export interface SnapshotItem {
  id: string;
  guildId: string;
  name: string;
  createdAt: string;
}

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getStatus: () => jsonFetch<RuntimeStatus>("/api/status"),
  getMe: () => jsonFetch<{ user: SessionUser | null }>("/api/auth/me"),
  logout: () => jsonFetch<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  getGuilds: () => jsonFetch<{ guilds: GuildSummary[] }>("/api/guilds"),
  getDiscordMeta: (guildId: string) =>
    jsonFetch<DiscordMeta>(`/api/guilds/${guildId}/discord-meta`),
  getConfig: (guildId: string) =>
    jsonFetch<{ config: GuildConfig }>(`/api/guilds/${guildId}/config`),
  saveConfig: (guildId: string, config: GuildConfig) =>
    jsonFetch<{ config: GuildConfig }>(`/api/guilds/${guildId}/config`, {
      method: "PUT",
      body: JSON.stringify(config),
    }),
  importConfig: (guildId: string, config: unknown) =>
    jsonFetch<{ config: GuildConfig }>(`/api/guilds/${guildId}/config/import`, {
      method: "POST",
      body: JSON.stringify(config),
    }),
  listAssets: (guildId: string) =>
    jsonFetch<{ assets: UploadedAsset[] }>(`/api/guilds/${guildId}/assets`),
  uploadAsset: (
    guildId: string,
    file: File,
    meta: {
      name: string;
      kind: UploadedAsset["kind"];
      registerDiscordEmoji: boolean;
      optimizeImage?: boolean;
    }
  ) => {
    const form = new FormData();
    form.append("file", file);
    form.append("name", meta.name);
    form.append("kind", meta.kind);
    form.append("registerDiscordEmoji", String(meta.registerDiscordEmoji));
    form.append("optimizeImage", String(Boolean(meta.optimizeImage)));
    return jsonFetch<{ asset: UploadedAsset }>(`/api/guilds/${guildId}/assets`, {
      method: "POST",
      body: form,
    });
  },
  deleteAsset: (guildId: string, assetId: string) =>
    jsonFetch<{ ok: boolean }>(`/api/guilds/${guildId}/assets/${assetId}`, {
      method: "DELETE",
    }),
  renderCardPreview: async (
    guildId: string,
    design: CardDesign,
    variables?: Record<string, string>
  ): Promise<string> => {
    const res = await fetch(`/api/guilds/${guildId}/cards/preview`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(variables ? { design, variables } : design),
    });
    if (!res.ok) throw new Error("Failed to render preview");
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },
  getDiagnostics: (guildId: string) =>
    jsonFetch<DiagnosticsReport>(`/api/guilds/${guildId}/diagnostics`),
  forceSyncCommands: (guildId: string) =>
    jsonFetch<{ ok: boolean; count: number; scope: string }>(
      `/api/guilds/${guildId}/commands/sync`,
      { method: "POST" }
    ),
  listSnapshots: (guildId: string) =>
    jsonFetch<{ snapshots: SnapshotItem[] }>(`/api/guilds/${guildId}/snapshots`),
  createSnapshot: (guildId: string, name: string) =>
    jsonFetch<{ snapshot: SnapshotItem }>(`/api/guilds/${guildId}/snapshots`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  restoreSnapshot: (guildId: string, snapshotId: string) =>
    jsonFetch<{ ok: boolean; config: GuildConfig }>(
      `/api/guilds/${guildId}/snapshots/${encodeURIComponent(snapshotId)}/restore`,
      { method: "POST" }
    ),
  deleteSnapshot: (guildId: string, snapshotId: string) =>
    jsonFetch<{ ok: boolean }>(
      `/api/guilds/${guildId}/snapshots/${encodeURIComponent(snapshotId)}`,
      { method: "DELETE" }
    ),
  sendTemplatePanel: (
    guildId: string,
    templateId: string,
    payload: {
      channelId?: string;
      editMessageId?: string;
      threadName?: string;
      appliedTags?: string[];
      sendToDm?: boolean;
      webhookPersona?: { name?: string; avatarAssetId?: string };
    }
  ) =>
    jsonFetch<{ ok: boolean; channelId: string; messageId: string }>(
      `/api/guilds/${guildId}/templates/${encodeURIComponent(templateId)}/send`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  runScheduledPostNow: (guildId: string, scheduleId: string) =>
    jsonFetch<{ ok: boolean; messageId: string }>(
      `/api/guilds/${guildId}/schedules/${encodeURIComponent(scheduleId)}/run`,
      { method: "POST" }
    ),
  syncStatsCounters: (guildId: string) =>
    jsonFetch<{ ok: boolean; updated: number }>(
      `/api/guilds/${guildId}/stats-counters/sync`,
      { method: "POST" }
    ),
  listEvents: (guildId: string) =>
    jsonFetch<{ events: LiveEventEntry[] }>(`/api/guilds/${guildId}/events`),
  clearEvents: (guildId: string) =>
    jsonFetch<{ ok: boolean }>(`/api/guilds/${guildId}/events`, { method: "DELETE" }),
  updateBotProfile: (
    guildId: string,
    payload: { nickname?: string; avatarAssetId?: string; bannerAssetId?: string }
  ) =>
    jsonFetch<{ ok: boolean; updated: string[] }>(`/api/guilds/${guildId}/bot-profile`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteMountedPanel: (guildId: string, panelId: string) =>
    jsonFetch<{ ok: boolean; config: GuildConfig }>(
      `/api/guilds/${guildId}/panels/${encodeURIComponent(panelId)}`,
      { method: "DELETE" }
    ),
  testWelcome: (guildId: string, channelId?: string) =>
    jsonFetch<{ ok: boolean; channelId: string; messageId: string }>(
      `/api/guilds/${guildId}/modules/welcome/test`,
      {
        method: "POST",
        body: JSON.stringify({ channelId }),
      }
    ),
  listAuditLogs: (guildId: string) =>
    jsonFetch<{
      logs: Array<{
        id: number;
        actorName: string;
        action: string;
        createdAt: string;
      }>;
    }>(`/api/guilds/${guildId}/audit`),
};
