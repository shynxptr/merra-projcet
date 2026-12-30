import { useState } from "react";
import {
  Download,
  Upload,
  Cpu,
  Radio,
  Layers,
  Settings2,
  History,
  Palette,
  Activity,
  Plus,
  Trash2,
  Send,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Bookmark,
  RotateCcw,
  RefreshCw,
  Terminal,
  Users,
  RadioTower,
  Database,
} from "lucide-react";
import type {
  GuildConfig,
  ModuleCatalogItem,
  PresenceActivity,
  UploadedAsset,
} from "@merra/shared";
import {
  api,
  type DiagnosticsReport,
  type DiscordMeta,
  type LiveEventEntry,
  type RuntimeStatus,
  type SnapshotItem,
} from "../lib/api.js";
import { ColorPickerField } from "../components/ColorPickerField.js";
import { SubTabs } from "../components/SubTabs.js";

interface OverviewTabProps {
  config: GuildConfig;
  status: RuntimeStatus;
  discordMeta: DiscordMeta;
  auditLogs: Array<{ id: number; actorName: string; action: string; createdAt: string }>;
  diagnostics: DiagnosticsReport | null;
  snapshots: SnapshotItem[];
  assets: UploadedAsset[];
  liveEvents: LiveEventEntry[];
  onChange: (next: GuildConfig) => void;
  onImport: (json: unknown) => Promise<void>;
  onCreateSnapshot: (name: string) => Promise<void>;
  onRestoreSnapshot: (snapshotId: string) => Promise<void>;
  onDeleteSnapshot: (snapshotId: string) => Promise<void>;
  onClearEvents: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type OverviewSubTab =
  | "identity"
  | "presence"
  | "modules"
  | "routing"
  | "team"
  | "console"
  | "diagnostics"
  | "audit";

const SUITE_LABELS: Record<string, string> = {
  all: "All Suites",
  panels: "Core & Panels",
  community: "Leveling & Community",
  voice_music: "Voice & Music",
  staff_mod: "Mod & Staff Ops",
  humas_crm: "Humas & CRM",
  booster_economy: "Booster & Economy",
};

export function OverviewTab({
  config,
  status,
  discordMeta,
  auditLogs,
  diagnostics,
  snapshots,
  assets,
  liveEvents,
  onChange,
  onImport,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
  onClearEvents,
  onNotify,
}: OverviewTabProps) {
  const [subTab, setSubTab] = useState<OverviewSubTab>("identity");
  const [suiteFilter, setSuiteFilter] = useState<string>("all");
  const [testingWelcome, setTestingWelcome] = useState(false);
  const [snapshotName, setSnapshotName] = useState("");
  const [syncingCmds, setSyncingCmds] = useState(false);
  const [botNick, setBotNick] = useState("");
  const [botAvatarId, setBotAvatarId] = useState("");
  const [botBannerId, setBotBannerId] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [newTeamId, setNewTeamId] = useState("");
  const [newTeamLabel, setNewTeamLabel] = useState("");
  const [newTeamRole, setNewTeamRole] = useState<"admin" | "designer">("designer");
  const [newVarKey, setNewVarKey] = useState("");
  const [newVarVal, setNewVarVal] = useState("");
  const [syncingStats, setSyncingStats] = useState(false);
  const accent = config.brand.primaryColor;
  const imageAssets = assets.filter((a) => a.kind !== "font");
  const voiceChannels = discordMeta.channels.filter((c) => c.type === 2);
  const customVars = config.customVariables ?? {};
  const statsCounters = config.statsCounters ?? [];
  const errorAlert = config.errorAlert ?? { enabled: false, channelId: "", dmOwner: true };

  const formatUptime = (sec: number) => {
    const d = Math.floor(sec / 86400);
    const h = Math.floor((sec % 86400) / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${sec % 60}s`;
  };

  const presence = config.presence ?? {
    status: "online" as const,
    rotateSeconds: 45,
    activities: [{ type: "watching" as const, text: "{server_name} · {member_count} members" }],
  };

  const activeCount = Object.values(config.modules).filter((m) => m.enabled).length;

  const welcomeCfg = config.modules["welcome"] ?? {
    enabled: true,
    channelIds: {},
    roleIds: {},
    options: {},
  };

  const updateWelcomeBinding = (
    patch: Partial<{ welcomeChannel: string; goodbyeChannel: string; autoRole: string }>
  ) => {
    onChange({
      ...config,
      modules: {
        ...config.modules,
        welcome: {
          ...welcomeCfg,
          channelIds: {
            ...welcomeCfg.channelIds,
            ...(patch.welcomeChannel !== undefined ? { welcome: patch.welcomeChannel } : {}),
            ...(patch.goodbyeChannel !== undefined ? { goodbye: patch.goodbyeChannel } : {}),
          },
          roleIds: {
            ...welcomeCfg.roleIds,
            ...(patch.autoRole !== undefined ? { autoRole: patch.autoRole } : {}),
          },
        },
      },
    });
  };

  const toggleModule = (mod: ModuleCatalogItem) => {
    const current = config.modules[mod.id] ?? {
      enabled: false,
      channelIds: {},
      roleIds: {},
      options: {},
    };
    onChange({
      ...config,
      modules: {
        ...config.modules,
        [mod.id]: {
          ...current,
          enabled: !current.enabled,
        },
      },
    });
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const parsed = JSON.parse(text);
    await onImport(parsed);
  };

  const visibleModules =
    suiteFilter === "all"
      ? status.catalog
      : status.catalog.filter((m) => m.suite === suiteFilter);

  return (
    <div className="space-y-4">
      {/* Compact Runtime Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="studio-card flex items-center gap-3 rounded-xl px-4 py-3">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
              status.botOnline
                ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                : "border-amber-500/25 bg-amber-500/10 text-amber-400"
            }`}
          >
            <Radio className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">Status & Ping</p>
            <p className="truncate text-xs font-bold text-white">
              {status.botOnline
                ? `${status.botTag} (${status.pingMs ?? 0}ms)`
                : "Studio Sandbox"}
            </p>
          </div>
        </div>

        <div className="studio-card flex items-center gap-3 rounded-xl px-4 py-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-500/25 bg-indigo-500/10 text-indigo-400">
            <Cpu className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">RAM & Uptime</p>
            <p className="truncate text-xs font-bold text-white">
              {status.memoryMb} MB · {formatUptime(status.uptimeSeconds ?? 0)}
            </p>
          </div>
        </div>

        <div className="studio-card flex items-center gap-3 rounded-xl px-4 py-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-500/25 bg-sky-500/10 text-sky-400">
            <Layers className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">Modules</p>
            <p className="truncate text-xs font-bold text-white">
              {activeCount} / {status.catalog.length} active
            </p>
          </div>
        </div>
      </div>

      {/* Sub-Tabs Navigation */}
      <SubTabs
        active={subTab}
        onChange={setSubTab}
        items={[
          { key: "identity", label: "Identity & Palette", icon: <Palette className="h-3.5 w-3.5" /> },
          {
            key: "presence",
            label: "Bot Presence",
            badge: presence.activities.length,
            icon: <Activity className="h-3.5 w-3.5" />,
          },
          {
            key: "modules",
            label: "Modules",
            badge: `${activeCount}/${status.catalog.length}`,
            icon: <Layers className="h-3.5 w-3.5" />,
          },
          { key: "routing", label: "Routing", icon: <Settings2 className="h-3.5 w-3.5" /> },
          {
            key: "team",
            label: "Team & Access",
            badge: (config.teamAccess ?? []).length,
            icon: <Users className="h-3.5 w-3.5" />,
          },
          {
            key: "console",
            label: "Live Console",
            badge: liveEvents.length,
            icon: <RadioTower className="h-3.5 w-3.5" />,
          },
          {
            key: "diagnostics",
            label: "Diagnostics",
            icon: <ShieldCheck className="h-3.5 w-3.5" />,
          },
          {
            key: "audit",
            label: "Audit Log",
            badge: auditLogs.length,
            icon: <History className="h-3.5 w-3.5" />,
          },
        ]}
        rightSlot={
          subTab === "identity" ? (
            <>
              <a
                href={`/api/guilds/${config.guildId}/config/export`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.08]"
              >
                <Download className="h-3 w-3" /> Export
              </a>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.08]">
                <Upload className="h-3 w-3" /> Import
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportFile(f);
                  }}
                />
              </label>
            </>
          ) : undefined
        }
      />

      {/* Tab 1: Identity & Palette + Personal Snapshots */}
      {subTab === "identity" && (
        <div className="space-y-4">
        <section className="studio-card space-y-5 rounded-2xl p-5">
          <div>
            <h2 className="text-sm font-bold text-white">Server Identity & Color Palette</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              No locked presets — every name and hex color links live across your studio, cards, and panels.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">Server Display Name</span>
              <input
                type="text"
                value={config.brand.serverName}
                onChange={(e) =>
                  onChange({
                    ...config,
                    brand: { ...config.brand, serverName: e.target.value },
                  })
                }
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3.5 py-2 text-sm text-white outline-none focus:border-white/25"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">Server Tagline</span>
              <input
                type="text"
                value={config.brand.tagline}
                onChange={(e) =>
                  onChange({
                    ...config,
                    brand: { ...config.brand, tagline: e.target.value },
                  })
                }
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3.5 py-2 text-sm text-white outline-none focus:border-white/25"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <ColorPickerField
              label="Primary Accent"
              value={config.brand.primaryColor}
              onChange={(hex) =>
                onChange({ ...config, brand: { ...config.brand, primaryColor: hex } })
              }
            />
            <ColorPickerField
              label="Secondary Accent"
              value={config.brand.secondaryColor}
              onChange={(hex) =>
                onChange({ ...config, brand: { ...config.brand, secondaryColor: hex } })
              }
            />
            <ColorPickerField
              label="Danger / Alert"
              value={config.brand.dangerColor}
              onChange={(hex) =>
                onChange({ ...config, brand: { ...config.brand, dangerColor: hex } })
              }
            />
            <ColorPickerField
              label="Surface Base"
              value={config.brand.surfaceColor}
              onChange={(hex) =>
                onChange({ ...config, brand: { ...config.brand, surfaceColor: hex } })
              }
            />
          </div>
        </section>

        {/* Custom Global Variables ({rules}, {ig}, {donasi}, etc.) */}
        <section className="studio-card space-y-3 rounded-2xl p-5">
          <div>
            <h3 className="text-sm font-bold text-white">
              Custom Global Variables ({Object.keys(customVars).length})
            </h3>
            <p className="text-[11px] text-zinc-400">
              Define reusable variables once (e.g. <code>rules</code> → <code>&lt;#123&gt;</code>) and use{" "}
              <code>{"{rules}"}</code> in every template, welcome message, and responder.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <input
              type="text"
              placeholder="key (e.g. rules or ig)"
              value={newVarKey}
              onChange={(e) => setNewVarKey(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""))}
              className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-1.5 font-mono text-xs text-white sm:col-span-4"
            />
            <input
              type="text"
              placeholder="value (e.g. @server_ig or <#channel_id>)"
              value={newVarVal}
              onChange={(e) => setNewVarVal(e.target.value)}
              className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-1.5 text-xs text-white sm:col-span-6"
            />
            <button
              type="button"
              onClick={() => {
                if (!newVarKey.trim()) return;
                onChange({
                  ...config,
                  customVariables: { ...customVars, [newVarKey.trim()]: newVarVal },
                });
                setNewVarKey("");
                setNewVarVal("");
              }}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 sm:col-span-2"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>

          {Object.keys(customVars).length > 0 && (
            <div className="divide-y divide-white/[0.06]">
              {Object.entries(customVars).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0 truncate">
                    <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-indigo-300">
                      {`{${k}}`}
                    </code>{" "}
                    <span className="text-zinc-500">→</span>{" "}
                    <span className="text-zinc-200">{v}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = { ...customVars };
                      delete next[k];
                      onChange({ ...config, customVariables: next });
                    }}
                    className="rounded-lg border border-white/10 p-1 text-zinc-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Personal Theme Snapshots (1-Click Save & Switch) */}
        <section className="studio-card space-y-3 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bookmark className="h-4 w-4 text-zinc-300" />
              <div>
                <h3 className="text-sm font-bold text-white">
                  Personal Theme Snapshots ({snapshots.length})
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Save your own setups (e.g. Normal, Anniversary, Ramadan) and switch in 1 click.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Snapshot name..."
                value={snapshotName}
                onChange={(e) => setSnapshotName(e.target.value)}
                className="w-40 rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-1.5 text-xs text-white outline-none focus:border-white/25"
              />
              <button
                type="button"
                onClick={async () => {
                  const label = snapshotName.trim() || `Snapshot ${snapshots.length + 1}`;
                  await onCreateSnapshot(label);
                  setSnapshotName("");
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
              >
                <Plus className="h-3.5 w-3.5" /> Save Snapshot
              </button>
            </div>
          </div>

          {snapshots.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No personal snapshots saved yet.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {snapshots.map((snap) => (
                <div key={snap.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-zinc-100">{snap.name}</p>
                    <p className="font-mono text-[10px] text-zinc-500">
                      {new Date(snap.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void onRestoreSnapshot(snap.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <RotateCcw className="h-3 w-3" /> Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteSnapshot(snap.id)}
                      className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        </div>
      )}

      {/* Tab 2: Bot Presence & Rotating Status */}
      {subTab === "presence" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div>
            <h2 className="text-sm font-bold text-white">Bot Status & Rotating Activities</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Customize live bot presence without touching code. Supports{" "}
              <code>{"{server_name}"}</code>, <code>{"{member_count}"}</code>, and{" "}
              <code>{"{guild_count}"}</code>.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">Online Status</span>
              <select
                value={presence.status}
                onChange={(e) =>
                  onChange({
                    ...config,
                    presence: { ...presence, status: e.target.value as any },
                  })
                }
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white"
              >
                <option value="online">🟢 Online</option>
                <option value="idle">🌙 Idle</option>
                <option value="dnd">⛔ Do Not Disturb</option>
                <option value="invisible">⚫ Invisible</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">
                Rotation Interval (seconds, min 15)
              </span>
              <input
                type="number"
                min={15}
                max={3600}
                value={presence.rotateSeconds}
                onChange={(e) =>
                  onChange({
                    ...config,
                    presence: {
                      ...presence,
                      rotateSeconds: Math.max(15, Number(e.target.value) || 45),
                    },
                  })
                }
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white"
              />
            </label>
          </div>

          <div className="space-y-2 border-t border-white/[0.06] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">
                Rotating Activities ({presence.activities.length}/10)
              </span>
              {presence.activities.length < 10 && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      presence: {
                        ...presence,
                        activities: [
                          ...presence.activities,
                          { type: "watching", text: "{member_count} members" },
                        ],
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-950 hover:bg-zinc-200"
                >
                  <Plus className="h-3 w-3" /> Add Status
                </button>
              )}
            </div>

            {presence.activities.map((act, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2">
                <select
                  value={act.type}
                  onChange={(e) => {
                    const next = [...presence.activities];
                    next[idx] = { ...act, type: e.target.value as PresenceActivity["type"] };
                    onChange({ ...config, presence: { ...presence, activities: next } });
                  }}
                  className="col-span-3 rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-2 text-xs text-white"
                >
                  <option value="watching">Watching</option>
                  <option value="playing">Playing</option>
                  <option value="listening">Listening</option>
                  <option value="competing">Competing</option>
                  <option value="custom">Custom</option>
                </select>
                <input
                  type="text"
                  value={act.text}
                  onChange={(e) => {
                    const next = [...presence.activities];
                    next[idx] = { ...act, text: e.target.value };
                    onChange({ ...config, presence: { ...presence, activities: next } });
                  }}
                  className="col-span-8 rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      presence: {
                        ...presence,
                        activities: presence.activities.filter((_, i) => i !== idx),
                      },
                    })
                  }
                  className="col-span-1 flex items-center justify-center rounded-xl border border-white/[0.08] text-zinc-400 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* Live Bot Profile Editor (Avatar, Banner & Nickname) */}
          <div className="space-y-3 border-t border-white/[0.06] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-white">
                  Live Bot Profile (Avatar, Banner & Server Nickname)
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Apply uploaded PNG/GIF assets directly to your bot without opening Discord Developer Portal.
                </p>
              </div>
              <button
                type="button"
                disabled={!status.botOnline || savingProfile}
                onClick={async () => {
                  setSavingProfile(true);
                  try {
                    const res = await api.updateBotProfile(config.guildId, {
                      ...(botNick.trim() ? { nickname: botNick } : {}),
                      ...(botAvatarId ? { avatarAssetId: botAvatarId } : {}),
                      ...(botBannerId ? { bannerAssetId: botBannerId } : {}),
                    });
                    onNotify(`Updated bot profile: ${res.updated.join(", ") || "no changes"}`);
                  } catch (err) {
                    onNotify((err as Error).message);
                  } finally {
                    setSavingProfile(false);
                  }
                }}
                className="rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-40"
              >
                {savingProfile ? "Applying..." : "Apply to Bot"}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">Server Nickname</span>
                <input
                  type="text"
                  placeholder="e.g. Merra Assistant"
                  value={botNick}
                  onChange={(e) => setBotNick(e.target.value)}
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">Bot Avatar (from Assets)</span>
                <select
                  value={botAvatarId}
                  onChange={(e) => setBotAvatarId(e.target.value)}
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white"
                >
                  <option value="">-- Keep current --</option>
                  {imageAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">Bot Banner (from Assets)</span>
                <select
                  value={botBannerId}
                  onChange={(e) => setBotBannerId(e.target.value)}
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white"
                >
                  <option value="">-- Keep current --</option>
                  {imageAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </section>
      )}

      {/* Tab 2: Modules */}
      {subTab === "modules" && (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(SUITE_LABELS).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSuiteFilter(key)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  suiteFilter === key
                    ? "border-white/25 bg-white/10 text-white"
                    : "border-white/[0.06] bg-white/[0.02] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {visibleModules.map((mod) => {
              const enabled = Boolean(config.modules[mod.id]?.enabled);
              return (
                <div
                  key={mod.id}
                  style={enabled ? { borderColor: `${accent}55` } : undefined}
                  className="studio-card flex items-start justify-between gap-4 rounded-xl p-3.5 transition hover:border-white/20"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">{mod.name}</span>
                      <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-400">
                        P{mod.phase}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                      {mod.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleModule(mod)}
                    style={enabled ? { backgroundColor: accent } : undefined}
                    className={`relative mt-0.5 h-5 w-10 shrink-0 rounded-full transition-colors ${
                      enabled ? "" : "bg-zinc-700/80"
                    }`}
                    aria-label={`Toggle ${mod.name}`}
                  >
                    <span
                      className={`block h-3.5 w-3.5 translate-y-[3px] rounded-full bg-white shadow transition-transform ${
                        enabled ? "translate-x-[22px]" : "translate-x-[3px]"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tab 3: Routing (Welcome, Voice Stats Counters, Owner Error Alert) */}
      {subTab === "routing" && (
        <div className="space-y-4">
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">Welcome & Goodbye Routing</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Bind live channels & optional join auto-role without touching code.
              </p>
            </div>
            <button
              type="button"
              disabled={!discordMeta.live || !welcomeCfg.channelIds?.welcome || testingWelcome}
              onClick={async () => {
                setTestingWelcome(true);
                try {
                  await api.saveConfig(config.guildId, config);
                  const res = await api.testWelcome(config.guildId, welcomeCfg.channelIds?.welcome);
                  onNotify(`Test Welcome sent to #${res.channelId}!`);
                } catch (err) {
                  onNotify((err as Error).message);
                } finally {
                  setTestingWelcome(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {testingWelcome ? "Sending..." : "1-Click Test Welcome"}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">Welcome Channel</span>
              <select
                value={welcomeCfg.channelIds?.welcome ?? ""}
                onChange={(e) => updateWelcomeBinding({ welcomeChannel: e.target.value })}
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white outline-none"
              >
                <option value="">
                  {discordMeta.live ? "-- Select channel --" : "Connect bot to pick channel"}
                </option>
                {discordMeta.channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    # {ch.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">Goodbye Channel</span>
              <select
                value={welcomeCfg.channelIds?.goodbye ?? ""}
                onChange={(e) => updateWelcomeBinding({ goodbyeChannel: e.target.value })}
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white outline-none"
              >
                <option value="">-- Disabled --</option>
                {discordMeta.channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    # {ch.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">Auto-Role on Join</span>
              <select
                value={welcomeCfg.roleIds?.autoRole ?? ""}
                onChange={(e) => updateWelcomeBinding({ autoRole: e.target.value })}
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white outline-none"
              >
                <option value="">-- None --</option>
                {discordMeta.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    @ {r.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        {/* Voice Channel Stats Counters */}
        <section className="studio-card space-y-3 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                Voice Channel Stats Counters ({statsCounters.length})
              </h3>
              <p className="text-xs text-zinc-400">
                Auto-renames locked voice channels every 10 minutes using{" "}
                <code>{"{member_count}"}</code>, <code>{"{boost_count}"}</code>, or custom variables.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!discordMeta.live || syncingStats}
                onClick={async () => {
                  setSyncingStats(true);
                  try {
                    await api.saveConfig(config.guildId, config);
                    const res = await api.syncStatsCounters(config.guildId);
                    onNotify(`Updated ${res.updated} voice counter channel(s)!`);
                  } catch (err) {
                    onNotify((err as Error).message);
                  } finally {
                    setSyncingStats(false);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-white disabled:opacity-40"
              >
                <RefreshCw className={`h-3 w-3 ${syncingStats ? "animate-spin" : ""}`} /> Sync Now
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    statsCounters: [
                      ...statsCounters,
                      {
                        id: `cnt-${Date.now().toString().slice(-5)}`,
                        channelId: voiceChannels[0]?.id || "",
                        format: "👥 Members: {member_count}",
                        enabled: true,
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-950 hover:bg-zinc-200"
              >
                <Plus className="h-3 w-3" /> Add Counter
              </button>
            </div>
          </div>

          {statsCounters.length > 0 && (
            <div className="space-y-2">
              {statsCounters.map((cnt, idx) => (
                <div key={cnt.id} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <select
                    value={cnt.channelId}
                    onChange={(e) => {
                      const next = [...statsCounters];
                      next[idx] = { ...cnt, channelId: e.target.value };
                      onChange({ ...config, statsCounters: next });
                    }}
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white sm:col-span-4"
                  >
                    <option value="">Select Voice Channel...</option>
                    {voiceChannels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        🔊 {ch.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={cnt.format}
                    onChange={(e) => {
                      const next = [...statsCounters];
                      next[idx] = { ...cnt, format: e.target.value };
                      onChange({ ...config, statsCounters: next });
                    }}
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-1.5 text-xs text-white sm:col-span-6"
                  />
                  <div className="flex items-center justify-between gap-2 sm:col-span-2">
                    <label className="inline-flex items-center gap-1 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        checked={cnt.enabled}
                        onChange={(e) => {
                          const next = [...statsCounters];
                          next[idx] = { ...cnt, enabled: e.target.checked };
                          onChange({ ...config, statsCounters: next });
                        }}
                      />
                      On
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...config,
                          statsCounters: statsCounters.filter((x) => x.id !== cnt.id),
                        })
                      }
                      className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Auto Owner Error Alert */}
        <section className="studio-card space-y-3 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">Auto Owner Error Alerts</h3>
              <p className="text-xs text-zinc-400">
                Automatically notify Owner DM or an alert channel if a responder, scheduler, or bot action errors.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
              <input
                type="checkbox"
                checked={errorAlert.enabled}
                onChange={(e) =>
                  onChange({ ...config, errorAlert: { ...errorAlert, enabled: e.target.checked } })
                }
              />
              Enabled
            </label>
          </div>

          {errorAlert.enabled && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">Alert Channel (optional)</span>
                <select
                  value={errorAlert.channelId}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      errorAlert: { ...errorAlert, channelId: e.target.value },
                    })
                  }
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white"
                >
                  <option value="">-- None --</option>
                  {discordMeta.channels
                    .filter((c) => c.type !== 2)
                    .map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        # {ch.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="flex items-end gap-2 pb-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={errorAlert.dmOwner}
                  onChange={(e) =>
                    onChange({ ...config, errorAlert: { ...errorAlert, dmOwner: e.target.checked } })
                  }
                />
                Also send DM to primary Owner (<code>OWNER_IDS</code>)
              </label>
            </div>
          )}
        </section>
        </div>
      )}

      {/* Tab: Team & Access (RBAC without editing .env) */}
      {subTab === "team" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div>
            <h2 className="text-sm font-bold text-white">Team & Access Manager (RBAC)</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Grant staff dashboard access by Discord User ID without editing <code>.env</code>.{" "}
              <strong>Admin</strong> = full access, <strong>Designer</strong> = Assets, Card Studio & Components V2 Builder only.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
            <input
              type="text"
              placeholder="Discord User ID (e.g. 123456789012345678)"
              value={newTeamId}
              onChange={(e) => setNewTeamId(e.target.value)}
              className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 font-mono text-xs text-white md:col-span-4"
            />
            <input
              type="text"
              placeholder="Staff name / label"
              value={newTeamLabel}
              onChange={(e) => setNewTeamLabel(e.target.value)}
              className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white md:col-span-4"
            />
            <select
              value={newTeamRole}
              onChange={(e) => setNewTeamRole(e.target.value as "admin" | "designer")}
              className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white md:col-span-2"
            >
              <option value="designer">Designer</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="button"
              onClick={() => {
                if (!newTeamId.trim()) return;
                const list = config.teamAccess ?? [];
                onChange({
                  ...config,
                  teamAccess: [
                    ...list.filter((t) => t.userId !== newTeamId.trim()),
                    {
                      userId: newTeamId.trim(),
                      label: newTeamLabel.trim() || newTeamId.trim(),
                      role: newTeamRole,
                    },
                  ],
                });
                setNewTeamId("");
                setNewTeamLabel("");
              }}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 md:col-span-2"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>

          {(config.teamAccess ?? []).length === 0 ? (
            <p className="text-xs text-zinc-500">
              No additional staff added yet. Only <code>OWNER_IDS</code> have access.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {(config.teamAccess ?? []).map((member) => (
                <div
                  key={member.userId}
                  className="flex items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-white">{member.label}</span>{" "}
                    <code className="ml-1 rounded bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-400">
                      {member.userId}
                    </code>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-300">
                      {member.role}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...config,
                          teamAccess: (config.teamAccess ?? []).filter(
                            (x) => x.userId !== member.userId
                          ),
                        })
                      }
                      className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab: Live Event Console (Real-Time Socket.IO) */}
      {subTab === "console" && (
        <section className="studio-card space-y-3 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-white">Live Event Console (Socket.IO)</h2>
              <p className="text-xs text-zinc-400">
                Real-time stream of commands, responders, scheduled posts, webhooks, and dashboard actions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onClearEvents()}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/10"
            >
              Clear
            </button>
          </div>

          <div className="max-h-96 overflow-y-auto rounded-xl border border-white/[0.06] bg-[#090a0e] p-3 font-mono text-xs">
            {liveEvents.length === 0 ? (
              <p className="py-8 text-center text-zinc-500">
                Waiting for live bot & dashboard events...
              </p>
            ) : (
              <div className="space-y-1.5">
                {liveEvents.map((ev) => {
                  const color =
                    ev.level === "error"
                      ? "text-rose-400"
                      : ev.level === "warn"
                        ? "text-amber-300"
                        : ev.level === "success"
                          ? "text-emerald-400"
                          : "text-sky-400";
                  return (
                    <div key={ev.id} className="flex items-start gap-2 leading-relaxed">
                      <span className="shrink-0 text-[10px] text-zinc-600">
                        {new Date(ev.timestamp).toLocaleTimeString()}
                      </span>
                      <span className={`shrink-0 font-semibold ${color}`}>[{ev.source}]</span>
                      <span className="text-zinc-200">{ev.message}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Tab 5: Diagnostics */}
      {subTab === "diagnostics" && (
        <section className="studio-card space-y-5 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">Setup & VPS Readiness Diagnostics</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Live checklist for environment security, Discord bot permissions, and database backup.
              </p>
            </div>
            <a
              href={`/api/guilds/${config.guildId}/backup/db`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-white hover:bg-white/10"
            >
              <Database className="h-3.5 w-3.5 text-emerald-400" /> Download Full .db Backup
            </a>
          </div>

          <div className="space-y-2">
            {(diagnostics?.checks ?? []).map((chk) => (
              <div
                key={chk.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#0d0e12] px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  {chk.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <div>
                    <p className="text-xs font-semibold text-white">{chk.label}</p>
                    <p className="text-[11px] text-zinc-400">{chk.detail}</p>
                  </div>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                    chk.ok
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {chk.ok ? "READY" : "CHECK"}
                </span>
              </div>
            ))}
          </div>

          {diagnostics?.guildLive && (
            <div className="border-t border-white/[0.06] pt-4">
              <p className="mb-2.5 text-xs font-semibold text-zinc-200">
                Bot Server Permissions
              </p>
              <div className="flex flex-wrap gap-2">
                {diagnostics.permissions.map((p) => (
                  <span
                    key={p.name}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                      p.ok
                        ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                        : "border-rose-500/25 bg-rose-500/10 text-rose-300"
                    }`}
                  >
                    {p.ok ? "✓" : "✕"} {p.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Slash Commands Explorer + 1-Click Force Re-Sync */}
          <div className="border-t border-white/[0.06] pt-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-zinc-300" />
                <p className="text-xs font-semibold text-zinc-200">
                  Registered Slash Commands ({diagnostics?.commands?.length ?? 0})
                </p>
              </div>
              <button
                type="button"
                disabled={!status.botOnline || syncingCmds}
                onClick={async () => {
                  setSyncingCmds(true);
                  try {
                    const res = await api.forceSyncCommands(config.guildId);
                    onNotify(`Force-synced ${res.count} slash command(s) (${res.scope})!`);
                  } catch (err) {
                    onNotify((err as Error).message);
                  } finally {
                    setSyncingCmds(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white/10 disabled:opacity-40"
              >
                <RefreshCw className={`h-3 w-3 ${syncingCmds ? "animate-spin" : ""}`} />
                {syncingCmds ? "Syncing..." : "Force Re-Sync Commands"}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(diagnostics?.commands ?? []).map((cmd) => {
                const modEnabled =
                  cmd.moduleId === "core" || Boolean(config.modules[cmd.moduleId]?.enabled);
                return (
                  <div
                    key={cmd.name}
                    className="flex items-start justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#0d0e12] px-3 py-2"
                  >
                    <div>
                      <p className="font-mono text-xs font-semibold text-white">/{cmd.name}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">{cmd.description}</p>
                    </div>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        modEnabled
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-zinc-800 text-zinc-500"
                      }`}
                    >
                      {cmd.moduleId}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Tab 4: Audit Log */}
      {subTab === "audit" && (
        <section className="studio-card rounded-2xl p-5">
          <h2 className="text-sm font-bold text-white">Recent Dashboard Audit Log</h2>
          {auditLogs.length === 0 ? (
            <p className="mt-2.5 text-xs text-zinc-500">No changes recorded yet.</p>
          ) : (
            <div className="mt-3 divide-y divide-white/[0.05]">
              {auditLogs.slice(0, 15).map((log) => (
                <div key={log.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <span className="font-medium text-zinc-200">{log.actorName}</span>{" "}
                    <span className="text-zinc-500">performed</span>{" "}
                    <code className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-zinc-300">
                      {log.action}
                    </code>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-500">
                    {new Date(log.createdAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
