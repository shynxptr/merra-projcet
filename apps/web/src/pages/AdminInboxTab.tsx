import { useEffect, useState } from "react";
import type { GuildConfig } from "@merra/shared";
import { STUDIO_BLUEPRINT_PRESETS } from "@merra/shared";
import {
  Inbox,
  Send,
  Stethoscope,
  Sparkles,
  CheckCheck,
  Eye,
  Trash2,
  Database,
  BellRing,
  ExternalLink,
  Copy,
} from "lucide-react";

interface Props {
  guildId: string;
  config: GuildConfig;
  channels: Array<{ id: string; name: string }>;
  onConfigReload: (cfg: GuildConfig) => void;
  onNotify: (msg: string) => void;
}

export function AdminInboxTab({ guildId, config, channels, onConfigReload, onNotify }: Props) {
  const [inbox, setInbox] = useState<{
    drafts: Array<{ id: string; kind: string; title: string; summary: string; status: string; createdAt: string }>;
    pendingMemories: Array<{ id: string; authorName: string; caption: string; eventTag: string }>;
    pendingLore: Array<{ id: string; term: string; definition: string; authorName: string }>;
    pendingWishlist: Array<{ id: string; kind: string; name: string; authorName: string; votes: string[] }>;
  }>({ drafts: [], pendingMemories: [], pendingLore: [], pendingWishlist: [] });

  const [snapshot, setSnapshot] = useState<{
    profiles: number;
    ticketsTotal: number;
    ticketsOpen: number;
    avgTicketRating: number | null;
    memoriesApproved: number;
    playlistTracks: number;
    showcasePosts: number;
    pulse: { total: number; counts: Record<string, number> };
    publicMetrics: { joinClicks: number; pageViews: number; cardsGenerated: number };
  } | null>(null);

  const [health, setHealth] = useState<{
    online: boolean;
    score: number;
    issues: Array<{ area: string; severity: string; message: string; fixAction?: string }>;
  } | null>(null);

  const [bcTitle, setBcTitle] = useState("");
  const [bcContent, setBcContent] = useState("");
  const [bcChannel, setBcChannel] = useState(channels[0]?.id || "");
  const [loading, setLoading] = useState(false);

  const refreshAll = async () => {
    const [inb, snap] = await Promise.all([
      fetch(`/api/guilds/${guildId}/inbox`, { credentials: "include" }).then((r) => r.json()).catch(() => null),
      fetch(`/api/guilds/${guildId}/engagement-snapshot`, { credentials: "include" }).then((r) => r.json()).catch(() => null),
    ]);
    if (inb) setInbox(inb);
    if (snap) setSnapshot(snap);
  };

  useEffect(() => {
    void refreshAll();
  }, [guildId]);

  const handleBulkApproveAll = async () => {
    const items = [
      ...inbox.drafts.filter((d) => d.status === "pending").map((d) => ({ kind: "draft", id: d.id })),
      ...inbox.pendingMemories.map((m) => ({ kind: "memory", id: m.id })),
      ...inbox.pendingLore.map((l) => ({ kind: "lore", id: l.id })),
      ...inbox.pendingWishlist.map((w) => ({ kind: "wishlist", id: w.id })),
    ];
    if (items.length === 0) {
      onNotify("Tidak ada antrean pending untuk disetujui.");
      return;
    }
    const res = await fetch(`/api/guilds/${guildId}/inbox/bulk-approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ items }),
    }).then((r) => r.json());
    onNotify(`✅ ${res.approved ?? 0} item berhasil disetujui sekaligus!`);
    void refreshAll();
  };

  const handlePublishDraft = async (id: string) => {
    const res = await fetch(`/api/guilds/${guildId}/inbox/drafts/${id}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ channelId: bcChannel || undefined }),
    }).then((r) => r.json());
    onNotify(res.demoMode ? "✅ Draft dipublikasikan ke Arsip Kabar (Demo Mode)!" : `✅ Draft terkirim ke ${res.deliveredChannels} channel!`);
    void refreshAll();
  };

  const handlePreviewDraft = async (id: string) => {
    const res = await fetch(`/api/guilds/${guildId}/inbox/drafts/${id}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({}),
    }).then((r) => r.json());
    onNotify(res.demoMode ? `👀 ${res.previewText}` : `👀 Test Preview terkirim (${res.sentTo})!`);
  };

  const handleBroadcast = async () => {
    if (!bcTitle.trim() || !bcContent.trim()) {
      onNotify("Judul dan isi pengumuman wajib diisi.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/guilds/${guildId}/broadcast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ title: bcTitle, content: bcContent, channelIds: bcChannel ? [bcChannel] : [] }),
      }).then((r) => r.json());
      if (res.ok) {
        setBcTitle("");
        setBcContent("");
        onNotify(res.demoMode ? "📣 Broadcast disimpan ke Arsip Kabar (Demo Mode)!" : `📣 Broadcast terkirim ke ${res.sent} channel!`);
        void refreshAll();
      }
    } finally {
      setLoading(false);
    }
  };

  const handleHealthCheck = async () => {
    const res = await fetch(`/api/guilds/${guildId}/health-check`, { credentials: "include" }).then((r) => r.json());
    setHealth(res);
    onNotify(`🩺 Skor Kesehatan Server: ${res.score}/100`);
  };

  const handleTestDm = async () => {
    const res = await fetch(`/api/guilds/${guildId}/test-dm`, { method: "POST", credentials: "include" }).then((r) => r.json());
    onNotify(res.ok ? "✅ Uji DM berhasil! Cek DM Discord kamu." : `⚠️ Status DM: ${res.status}`);
  };

  const handleSeedDemo = async () => {
    const res = await fetch(`/api/guilds/${guildId}/demo/seed`, { method: "POST", credentials: "include" }).then((r) => r.json());
    onNotify(res.seeded ? "🌱 Data Demo Fase 2 berhasil diisi!" : "Data demo sudah ada di server ini.");
    void refreshAll();
  };

  const handleClearDemo = async () => {
    const res = await fetch(`/api/guilds/${guildId}/demo/clear`, { method: "POST", credentials: "include" }).then((r) => r.json());
    onNotify(`🧹 ${res.removed ?? 0} data demo dibersihkan!`);
    void refreshAll();
  };

  const handleApplyPreset = async (presetId: string) => {
    const res = await fetch(`/api/guilds/${guildId}/presets/${presetId}`, { method: "POST", credentials: "include" }).then((r) => r.json());
    if (res.config) {
      onConfigReload(res.config);
      onNotify(`🎨 Blueprint "${res.applied.name}" diterapkan!`);
    }
  };

  const handleCopyGuideMarkdown = async () => {
    const text = await fetch(`/api/guilds/${guildId}/guide-markdown`, { credentials: "include" }).then((r) => r.text());
    await navigator.clipboard.writeText(text);
    onNotify("📋 Markdown Panduan & Aturan disalin ke clipboard!");
  };

  const publicUrl = config.phase2.publicSite.slug
    ? `/s/${encodeURIComponent(config.phase2.publicSite.slug)}`
    : `/s/${guildId}`;

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900/60 p-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Inbox className="h-5 w-5 text-indigo-400" /> Unified Admin Inbox & Superpowers
          </h2>
          <p className="text-xs text-zinc-400">
            Review draft pengumuman otomatis, setujui kiriman member sekaligus, broadcast multi-channel, & cek kesehatan server.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={publicUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
          >
            <ExternalLink className="h-3.5 w-3.5" /> 👀 Lihat sebagai Visitor
          </a>
          <a
            href={`/portal?g=${guildId}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" /> ✨ Buka Member Portal
          </a>
          <button
            onClick={handleBulkApproveAll}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <CheckCheck className="h-3.5 w-3.5" /> Bulk Approve Semua
          </button>
        </div>
      </div>

      {/* Engagement Snapshot */}
      {snapshot && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-4">
            <div className="text-xs text-zinc-400">Profil Member</div>
            <div className="mt-1 text-2xl font-bold text-white">{snapshot.profiles}</div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-4">
            <div className="text-xs text-zinc-400">Tiket (Terbuka / Total)</div>
            <div className="mt-1 text-2xl font-bold text-white">
              {snapshot.ticketsOpen} / {snapshot.ticketsTotal}
            </div>
            <div className="text-[11px] text-amber-300">
              {snapshot.avgTicketRating ? `⭐ Rata-rata ${snapshot.avgTicketRating}/5` : "Belum ada rating"}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-4">
            <div className="text-xs text-zinc-400">Kenangan · Playlist · Karya</div>
            <div className="mt-1 text-2xl font-bold text-white">
              {snapshot.memoriesApproved} · {snapshot.playlistTracks} · {snapshot.showcasePosts}
            </div>
          </div>
          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-4">
            <div className="text-xs text-zinc-400">Pulse Check · Kartu Dibuat</div>
            <div className="mt-1 text-2xl font-bold text-white">
              {snapshot.pulse.total} · {snapshot.publicMetrics.cardsGenerated}
            </div>
          </div>
        </div>
      )}

      {/* Unified Inbox Queue + Manual Broadcast */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">📬 Antrean Draft & Persetujuan Member</h3>
          {inbox.drafts.length === 0 && inbox.pendingMemories.length === 0 && inbox.pendingLore.length === 0 ? (
            <p className="text-xs text-zinc-400">Inbox bersih! Klik "Seed Data Demo" di bawah untuk melihat contoh draft.</p>
          ) : (
            <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
              {inbox.drafts.map((d) => (
                <div key={d.id} className="rounded-xl border border-white/10 bg-zinc-950/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-indigo-300 uppercase">{d.kind}</span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-zinc-300">{d.status}</span>
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white">{d.title}</div>
                  <p className="mt-0.5 text-xs text-zinc-400">{d.summary}</p>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      onClick={() => handlePreviewDraft(d.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/10"
                    >
                      <Eye className="h-3 w-3" /> Test Preview
                    </button>
                    {d.status !== "published" && (
                      <button
                        onClick={() => handlePublishDraft(d.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <Send className="h-3 w-3" /> Publish
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {inbox.pendingMemories.map((m) => (
                <div key={m.id} className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-zinc-200">
                  📸 <strong>Kenangan ({m.eventTag})</strong> oleh {m.authorName}: "{m.caption}"
                </div>
              ))}
              {inbox.pendingLore.map((l) => (
                <div key={l.id} className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-xs text-zinc-200">
                  📖 <strong>Usulan Kamus: {l.term}</strong> oleh {l.authorName} — {l.definition}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Manual Multi-Channel Broadcast */}
        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Send className="h-4 w-4 text-emerald-400" /> Manual Broadcast & Arsip Kabar
          </h3>
          <p className="text-xs text-zinc-400">
            Kirim pengumuman ke channel pilihan sekaligus otomatis mengarsipkannya ke `/kabar` & Halaman Publik.
          </p>
          <input
            value={bcTitle}
            onChange={(e) => setBcTitle(e.target.value)}
            placeholder="Judul Pengumuman..."
            className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
          <textarea
            value={bcContent}
            onChange={(e) => setBcContent(e.target.value)}
            rows={4}
            placeholder="Tulis isi pengumuman di sini..."
            className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
          <div className="flex items-center gap-2">
            <select
              value={bcChannel}
              onChange={(e) => setBcChannel(e.target.value)}
              className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-200"
            >
              <option value="">Arsip Kabar Saja (atau pilih channel Discord)</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  #{ch.name}
                </option>
              ))}
            </select>
            <button
              disabled={loading}
              onClick={handleBroadcast}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              Kirim Broadcast
            </button>
          </div>
        </div>
      </div>

      {/* Studio Blueprint Presets + Health & Demo Tools */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">🎨 4 Studio Blueprint Starter Presets</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {STUDIO_BLUEPRINT_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => handleApplyPreset(p.id)}
                className="flex flex-col items-start rounded-xl border border-white/10 bg-zinc-950/70 p-3 text-left hover:border-indigo-400/50"
              >
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: p.primaryColor }} />
                  <span className="text-xs font-bold text-white">{p.name}</span>
                </div>
                <span className="mt-1 text-[11px] text-zinc-400">{p.description}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">🛠️ Admin Health & Studio Demo Tools</h3>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleHealthCheck}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
            >
              <Stethoscope className="h-3.5 w-3.5 text-emerald-400" /> Cek Kesehatan Panel & Role
            </button>
            <button
              onClick={handleTestDm}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
            >
              <BellRing className="h-3.5 w-3.5 text-indigo-400" /> Uji Kirim DM ke Saya
            </button>
            <button
              onClick={handleCopyGuideMarkdown}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
            >
              <Copy className="h-3.5 w-3.5 text-cyan-400" /> Salin Guide Markdown
            </button>
            <button
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25"
            >
              <Database className="h-3.5 w-3.5" /> Seed Data Demo
            </button>
            <button
              onClick={handleClearDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
            >
              <Trash2 className="h-3.5 w-3.5" /> 1-Klik Hapus Demo
            </button>
          </div>
          {health && (
            <div className="mt-2 rounded-xl border border-white/10 bg-zinc-950/70 p-3 text-xs space-y-1.5">
              <div className="font-bold text-white">Skor Kesehatan: {health.score}/100</div>
              {health.issues.length === 0 ? (
                <div className="text-emerald-400">✅ Semua channel & role sehat tanpa masalah!</div>
              ) : (
                health.issues.map((iss, idx) => (
                  <div key={idx} className={iss.severity === "error" ? "text-rose-300" : "text-amber-300"}>
                    • [{iss.area}] {iss.message}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
