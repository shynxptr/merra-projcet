import { Suspense, lazy, useEffect, useState } from "react";
import {
  LayoutGrid,
  Image as ImageIcon,
  Palette,
  MessageSquareCode,
  Save,
  Check,
  Sparkles,
  CircleDot,
  Undo2,
  Redo2,
  Zap,
  Inbox,
  SlidersHorizontal,
  Scale,
  Users,
  Radio,
} from "lucide-react";
import { io } from "socket.io-client";
import type { GuildConfig, UploadedAsset } from "@merra/shared";
import {
  api,
  type DiagnosticsReport,
  type DiscordMeta,
  type GuildSummary,
  type LiveEventEntry,
  type RuntimeStatus,
  type SessionUser,
  type SnapshotItem,
} from "./lib/api.js";
const OverviewTab = lazy(() =>
  import("./pages/OverviewTab.js").then((m) => ({ default: m.OverviewTab }))
);
const AssetsEmojiTab = lazy(() =>
  import("./pages/AssetsEmojiTab.js").then((m) => ({ default: m.AssetsEmojiTab }))
);
const CardStudioTab = lazy(() =>
  import("./pages/CardStudioTab.js").then((m) => ({ default: m.CardStudioTab }))
);
const MessageBuilderTab = lazy(() =>
  import("./pages/MessageBuilderTab.js").then((m) => ({ default: m.MessageBuilderTab }))
);
const AutomationTab = lazy(() =>
  import("./pages/AutomationTab.js").then((m) => ({ default: m.AutomationTab }))
);
const AdminInboxTab = lazy(() =>
  import("./pages/AdminInboxTab.js").then((m) => ({ default: m.AdminInboxTab }))
);
const Phase2StudioTab = lazy(() =>
  import("./pages/Phase2StudioTab.js").then((m) => ({ default: m.Phase2StudioTab }))
);
const Phase3StudioTab = lazy(() =>
  import("./pages/Phase3StudioTab.js").then((m) => ({ default: m.Phase3StudioTab }))
);
const ModerationTab = lazy(() =>
  import("./pages/ModerationTab.js").then((m) => ({ default: m.ModerationTab }))
);
const StaffOpsTab = lazy(() =>
  import("./pages/StaffOpsTab.js").then((m) => ({ default: m.StaffOpsTab }))
);
const PublicSitePage = lazy(() =>
  import("./pages/PublicSitePage.js").then((m) => ({ default: m.PublicSitePage }))
);
const MemberPortalPage = lazy(() =>
  import("./pages/MemberPortalPage.js").then((m) => ({ default: m.MemberPortalPage }))
);

type TabKey =
  | "overview"
  | "inbox"
  | "phase2"
  | "phase3"
  | "moderation"
  | "staffops"
  | "assets"
  | "cards"
  | "messages"
  | "automation";

export function App() {
  const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
  const searchParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();

  if (pathname.startsWith("/s/")) {
    const slug = decodeURIComponent(pathname.slice(3).split("/")[0] || "demo-guild");
    return (
      <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#09090b] text-xs text-zinc-400">Memuat Halaman Publik...</div>}>
        <PublicSitePage guildOrSlug={slug} />
      </Suspense>
    );
  }

  if (pathname.startsWith("/portal")) {
    const gid = searchParams.get("g") || "demo-guild";
    return (
      <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-[#09090b] text-xs text-zinc-400">Memuat Member Portal...</div>}>
        <MemberPortalPage guildId={gid} />
      </Suspense>
    );
  }

  return <AdminStudioApp />;
}

function AdminStudioApp() {
  const [status, setStatus] = useState<RuntimeStatus | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [guilds, setGuilds] = useState<GuildSummary[]>([]);
  const [activeGuildId, setActiveGuildId] = useState<string>("");
  const [config, setConfig] = useState<GuildConfig | null>(null);
  const [assets, setAssets] = useState<UploadedAsset[]>([]);
  const [discordMeta, setDiscordMeta] = useState<DiscordMeta>({
    live: false,
    channels: [],
    roles: [],
    emojis: [],
  });
  const [auditLogs, setAuditLogs] = useState<
    Array<{ id: number; actorName: string; action: string; createdAt: string }>
  >([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsReport | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>([]);
  const [liveEvents, setLiveEvents] = useState<LiveEventEntry[]>([]);
  const [past, setPast] = useState<GuildConfig[]>([]);
  const [future, setFuture] = useState<GuildConfig[]>([]);
  const [tab, setTab] = useState<TabKey>("overview");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const accent = config?.brand.primaryColor || "#7C83FD";
  const secondary = config?.brand.secondaryColor || "#34D399";

  // Dynamically sync CSS variables to the user's own chosen palette (zero locked themes!)
  useEffect(() => {
    document.documentElement.style.setProperty("--merra-accent", accent);
    document.documentElement.style.setProperty("--merra-secondary", secondary);
  }, [accent, secondary]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  useEffect(() => {
    async function boot() {
      const [st, me] = await Promise.all([api.getStatus(), api.getMe()]);
      setStatus(st);
      setUser(me.user);
      if (me.user) {
        const gRes = await api.getGuilds();
        setGuilds(gRes.guilds);
        if (gRes.guilds[0]) setActiveGuildId(gRes.guilds[0].id);
      }
    }
    void boot();
  }, []);

  useEffect(() => {
    if (!activeGuildId) return;
    async function loadGuild() {
      const [cfgRes, astRes, metaRes, auditRes, diagRes, snapRes, evRes] = await Promise.all([
        api.getConfig(activeGuildId),
        api.listAssets(activeGuildId),
        api.getDiscordMeta(activeGuildId),
        api.listAuditLogs(activeGuildId),
        api.getDiagnostics(activeGuildId).catch(() => null),
        api.listSnapshots(activeGuildId).catch(() => ({ snapshots: [] })),
        api.listEvents(activeGuildId).catch(() => ({ events: [] })),
      ]);
      setConfig(cfgRes.config);
      setAssets(astRes.assets);
      setDiscordMeta(metaRes);
      setAuditLogs(auditRes.logs);
      setDiagnostics(diagRes);
      setSnapshots(snapRes.snapshots);
      setLiveEvents(evRes.events);
      setPast([]);
      setFuture([]);
      setDirty(false);
    }
    void loadGuild();

    const socket = io();
    socket.emit("guild:join", activeGuildId);
    socket.on("config:updated", (updated: GuildConfig) => {
      setConfig(updated);
      setDirty(false);
    });
    socket.on("event:log", (entry: LiveEventEntry) => {
      setLiveEvents((prev) => [entry, ...prev].slice(0, 100));
    });
    return () => {
      socket.disconnect();
    };
  }, [activeGuildId]);

  const handleConfigChange = (next: GuildConfig) => {
    if (config) {
      setPast((prev) => [...prev.slice(-29), config]);
      setFuture([]);
    }
    setConfig(next);
    setDirty(true);
  };

  const handleUndo = () => {
    if (!config || past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [config, ...prev.slice(0, 29)]);
    setConfig(previous);
    setDirty(true);
  };

  const handleRedo = () => {
    if (!config || future.length === 0) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev.slice(-29), config]);
    setConfig(next);
    setDirty(true);
  };

  const handleSave = async () => {
    if (!config || !activeGuildId) return;
    setSaving(true);
    try {
      const res = await api.saveConfig(activeGuildId, config);
      setConfig(res.config);
      setDirty(false);
      const auditRes = await api.listAuditLogs(activeGuildId);
      setAuditLogs(auditRes.logs);
      notify("Saved configuration to database!");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (dirty && !saving) void handleSave();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "z" &&
        !e.shiftKey &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z")) &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dirty, saving, config, activeGuildId, past, future]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  if (!status) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-sm text-zinc-400">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-zinc-900/70 px-5 py-3 shadow-2xl">
          <Sparkles className="h-4 w-4 animate-pulse text-indigo-400" />
          <span>Booting Project Merra Studio...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#09090b] p-6 text-center">
        <div
          className="pointer-events-none absolute -top-40 h-96 w-96 rounded-full opacity-20 blur-[120px]"
          style={{ backgroundColor: accent }}
        />
        <div className="studio-card relative max-w-md rounded-3xl p-8">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl text-lg font-extrabold text-white shadow-lg"
            style={{ backgroundColor: accent, boxShadow: `0 10px 30px -6px ${accent}80` }}
          >
            M
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-white">Project Merra</h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Zero-Hardcode All-in-One Discord Engine & Visual Companion Studio.
          </p>
          <a
            href="/api/auth/login"
            className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-[#5865F2] px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-[#5865F2]/25 transition hover:bg-[#4752C4]"
          >
            Sign in with Discord
          </a>
        </div>
      </div>
    );
  }

  const navItems: Array<{ key: TabKey; label: string; desc: string; icon: typeof LayoutGrid }> = [
    { key: "overview", label: "Overview & Modules", desc: "Identity, toggles & routing", icon: LayoutGrid },
    { key: "inbox", label: "Admin Inbox & Tools", desc: "Drafts, broadcast & health", icon: Inbox },
    { key: "phase2", label: "Member Suite (F2)", desc: "Public site, tickets & profiles", icon: SlidersHorizontal },
    { key: "phase3", label: "Voice, Level & Music (F3)", desc: "TempVoice, Role Shop & Radio", icon: Radio },
    { key: "moderation", label: "Moderation & Pasal", desc: "Buku pasal, poin & Two-Key", icon: Scale },
    { key: "staffops", label: "Staff, Oprec & Humas", desc: "KPI, oprec, partner & invites", icon: Users },
    { key: "assets", label: "Assets & Emojis", desc: "PNG, GIF, icons & fonts", icon: ImageIcon },
    { key: "cards", label: "Card / Banner Studio", desc: "Interactive canvas editor", icon: Palette },
    { key: "messages", label: "Components V2 Builder", desc: "Live panels & sync", icon: MessageSquareCode },
    { key: "automation", label: "Automation & Copy", desc: "Responders, schedules & i18n", icon: Zap },
  ];

  const activeNav = navItems.find((n) => n.key === tab);

  return (
    <div className="relative flex min-h-screen bg-[#09090b] text-zinc-100">
      {/* Subtle Ambient Top Glow linked to user's own accent color */}
      <div
        className="pointer-events-none fixed left-1/2 top-0 z-0 h-64 w-[48rem] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-[0.11] blur-[110px] transition-colors duration-500"
        style={{ backgroundColor: accent }}
      />

      {/* Sidebar */}
      <aside className="relative z-10 hidden w-72 shrink-0 flex-col border-r border-white/[0.06] bg-[#0b0c10]/90 p-5 backdrop-blur-xl md:flex">
        <div className="flex items-center gap-3 px-1">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl text-base font-extrabold text-white shadow-lg transition-colors"
            style={{
              backgroundColor: accent,
              boxShadow: `0 8px 24px -6px ${accent}88`,
            }}
          >
            M
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-white">Project Merra</p>
            <p className="truncate text-[11px] text-zinc-500">Zero-Hardcode Studio</p>
          </div>
        </div>

        {/* Live Status Pill */}
        <div className="mt-5 flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-300">
            <span
              className={`h-2 w-2 rounded-full ${
                status.botOnline ? "animate-pulse bg-emerald-400" : "bg-amber-400"
              }`}
            />
            {status.botOnline ? "Bot Online" : "Studio Sandbox"}
          </span>
          <span className="font-mono text-zinc-500">{status.memoryMb} MB</span>
        </div>

        {/* Active Server Selector */}
        <div className="mt-5">
          <label className="px-1 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Active Server
          </label>
          <select
            value={activeGuildId}
            onChange={(e) => setActiveGuildId(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-white/[0.08] bg-[#111217] px-3 py-2.5 text-xs font-medium text-white outline-none transition focus:border-white/25"
          >
            {guilds.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} {g.live ? "" : "(Sandbox)"}
              </option>
            ))}
          </select>
        </div>

        {/* Navigation */}
        <nav className="mt-6 flex flex-1 flex-col gap-1.5">
          <span className="px-1 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Workspace
          </span>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                  active
                    ? "bg-white/[0.07] text-white shadow-inner"
                    : "text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200"
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full"
                    style={{ backgroundColor: accent }}
                  />
                )}
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ${
                    active
                      ? "border-white/15 bg-white/[0.06] text-white"
                      : "border-white/[0.05] bg-transparent text-zinc-500 group-hover:text-zinc-300"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold">{item.label}</p>
                  <p className="truncate text-[10px] text-zinc-500">{item.desc}</p>
                </div>
              </button>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
          {user.avatarUrl ? (
            <img src={user.avatarUrl} alt="" className="h-7 w-7 rounded-full" />
          ) : (
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-800 text-[11px] font-bold text-zinc-200">
              {(user.globalName || user.username).slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-zinc-200">
              {user.globalName || user.username}
            </p>
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">{user.role}</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="relative z-10 flex-1 overflow-y-auto">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-white/[0.06] bg-[#09090b]/80 px-6 py-4 backdrop-blur-xl">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-white">
                {activeNav?.label}
              </h1>
              {dirty && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  <CircleDot className="h-2.5 w-2.5" /> Unsaved
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500">
              {config?.brand.serverName || "My Server"} · {activeNav?.desc}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-1 rounded-xl border border-white/[0.07] bg-white/[0.02] p-1 sm:flex">
              <button
                type="button"
                disabled={past.length === 0}
                onClick={handleUndo}
                title="Undo (Ctrl+Z)"
                className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 disabled:opacity-30"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={future.length === 0}
                onClick={handleRedo}
                title="Redo (Ctrl+Y)"
                className="rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/10 disabled:opacity-30"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              disabled={!dirty || saving}
              onClick={() => void handleSave()}
              title="Shortcut: Ctrl+S"
              style={
                dirty
                  ? {
                      backgroundColor: accent,
                      boxShadow: `0 8px 24px -6px ${accent}99`,
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                dirty
                  ? "text-white hover:brightness-110"
                  : "border border-white/[0.08] bg-white/[0.03] text-zinc-500"
              }`}
            >
              {saving ? (
                "Saving..."
              ) : dirty ? (
                <>
                  <Save className="h-3.5 w-3.5" /> Save Changes
                  <kbd className="hidden rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px] sm:inline">
                    Ctrl+S
                  </kbd>
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" /> All Saved
                </>
              )}
            </button>
          </div>
        </header>

        {/* Mobile Nav Bar */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.06] bg-[#0b0c10] px-4 py-2.5 md:hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-white/10 text-white"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="mx-auto max-w-6xl p-6">
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-20 text-xs text-zinc-500">
                Loading studio module...
              </div>
            }
          >
          {config && tab === "overview" && (
            <OverviewTab
              config={config}
              status={status}
              discordMeta={discordMeta}
              auditLogs={auditLogs}
              diagnostics={diagnostics}
              snapshots={snapshots}
              assets={assets}
              liveEvents={liveEvents}
              onChange={handleConfigChange}
              onImport={async (json) => {
                const res = await api.importConfig(activeGuildId, json);
                setConfig(res.config);
                setDirty(false);
                notify("Imported configuration successfully!");
              }}
              onCreateSnapshot={async (name) => {
                if (config) await api.saveConfig(activeGuildId, config);
                const res = await api.createSnapshot(activeGuildId, name);
                setSnapshots((prev) => [res.snapshot, ...prev]);
                setDirty(false);
                notify(`Saved personal snapshot "${res.snapshot.name}"!`);
              }}
              onRestoreSnapshot={async (snapshotId) => {
                const res = await api.restoreSnapshot(activeGuildId, snapshotId);
                setConfig(res.config);
                setDirty(false);
                notify("Restored snapshot!");
              }}
              onDeleteSnapshot={async (snapshotId) => {
                await api.deleteSnapshot(activeGuildId, snapshotId);
                setSnapshots((prev) => prev.filter((s) => s.id !== snapshotId));
                notify("Snapshot deleted.");
              }}
              onClearEvents={async () => {
                await api.clearEvents(activeGuildId);
                setLiveEvents([]);
              }}
              onNotify={notify}
            />
          )}

          {config && tab === "assets" && (
            <AssetsEmojiTab
              config={config}
              assets={assets}
              emojiSlots={status.emojiSlots}
              discordMeta={discordMeta}
              onChange={handleConfigChange}
              onUpload={async (file, meta) => {
                const res = await api.uploadAsset(activeGuildId, file, meta);
                setAssets((prev) => [res.asset, ...prev]);
                notify(`Uploaded "${res.asset.name}"!`);
              }}
              onDelete={async (assetId) => {
                await api.deleteAsset(activeGuildId, assetId);
                setAssets((prev) => prev.filter((a) => a.id !== assetId));
                notify("Asset deleted.");
              }}
            />
          )}

          {config && tab === "cards" && (
            <CardStudioTab
              guildId={activeGuildId}
              config={config}
              assets={assets}
              onChange={handleConfigChange}
              onQuickUpload={async (file, meta) => {
                const res = await api.uploadAsset(activeGuildId, file, meta);
                setAssets((prev) => [res.asset, ...prev]);
                notify(`Uploaded "${res.asset.name}"!`);
                return res.asset;
              }}
            />
          )}

          {config && tab === "messages" && (
            <MessageBuilderTab
              guildId={activeGuildId}
              config={config}
              assets={assets}
              discordMeta={discordMeta}
              onChange={handleConfigChange}
              onNotify={notify}
            />
          )}

          {config && tab === "inbox" && (
            <AdminInboxTab
              guildId={activeGuildId}
              config={config}
              channels={discordMeta.channels}
              onConfigReload={(updated) => {
                setConfig(updated);
                setDirty(false);
              }}
              onNotify={notify}
            />
          )}

          {config && tab === "phase2" && (
            <Phase2StudioTab
              config={config}
              channels={discordMeta.channels}
              onChange={handleConfigChange}
            />
          )}

          {config && tab === "phase3" && (
            <Phase3StudioTab
              guildId={activeGuildId}
              config={config}
              discordMeta={discordMeta}
              onChange={handleConfigChange}
              onNotify={notify}
            />
          )}

          {config && tab === "moderation" && (
            <ModerationTab
              guildId={activeGuildId}
              config={config}
              discordMeta={discordMeta}
              onChange={handleConfigChange}
              onConfigReload={(updated) => {
                setConfig(updated);
                setDirty(false);
              }}
              onNotify={notify}
            />
          )}

          {config && tab === "staffops" && (
            <StaffOpsTab
              guildId={activeGuildId}
              config={config}
              discordMeta={discordMeta}
              onChange={handleConfigChange}
              onNotify={notify}
            />
          )}

          {config && tab === "automation" && (
            <AutomationTab
              config={config}
              discordMeta={discordMeta}
              onChange={handleConfigChange}
              onNotify={notify}
            />
          )}
          </Suspense>
        </div>
      </main>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-white/15 bg-[#14151a]/95 px-4 py-2.5 text-xs font-medium text-white shadow-2xl backdrop-blur-xl">
          <Sparkles className="h-3.5 w-3.5" style={{ color: accent }} />
          {toast}
        </div>
      )}
    </div>
  );
}
