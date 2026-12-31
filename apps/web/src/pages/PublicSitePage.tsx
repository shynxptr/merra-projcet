import { useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  Search,
  Shuffle,
  Music,
  BookOpen,
  Heart,
  Gift,
  Camera,
  ShieldCheck,
  Terminal,
  Copy,
  Sun,
  Moon,
  ExternalLink,
  Share2,
  Calendar,
  Award,
  Activity,
} from "lucide-react";

interface PublicSiteData {
  guildId: string;
  server: {
    name: string;
    iconUrl: string | null;
    memberCount: number;
    onlineCount: number;
    boostCount: number;
    botOnline: boolean;
    pingMs: number;
    uptimeSeconds: number;
  };
  brand: { serverName: string; primaryColor: string; secondaryColor: string; tagline: string };
  publicSite: {
    slug: string;
    inviteUrl: string;
    heroDescription: string;
    footerText: string;
    liveTickerEnabled: boolean;
    maintenanceBanner: { enabled: boolean; text: string; tone: string };
    teamShowcase: Array<{ name: string; roleTitle: string; bio: string; avatarUrl: string }>;
    channelPreviews: Array<{ name: string; emoji: string; description: string }>;
    sections: Array<{ id: string; label: string; enabled: boolean }>;
  };
  announcements: {
    countdowns: Array<{ id: string; title: string; description: string; targetAt: string }>;
    communityGoal: { enabled: boolean; label: string; currentValue: number; targetValue: number };
  };
  newsArchive: Array<{ id: string; title: string; summary: string; kind: string; createdAt: string }>;
  giveaways: Array<{ id: string; prize: string; winnersCount: number; endsAt: string; totalEntries: number }>;
  memories: Array<{ id: string; authorName: string; imageUrl: string; caption: string; eventTag: string; createdAt: string }>;
  showcase: Array<{ id: string; authorName: string; title: string; category: string; imageUrl: string; likes: string[] }>;
  playlist: Array<{ id: string; title: string; artist: string; authorName: string; url: string; note: string; likes: string[]; isFeaturedWeek: boolean }>;
  recs: Array<{ id: string; category: string; title: string; authorName: string; url: string; note: string; likes: string[] }>;
  shoutouts: Array<{ id: string; fromUserName: string; toUserName: string; message: string; color: string; isTestimonial: boolean }>;
  lore: Array<{ id: string; term: string; definition: string; authorName: string; views: number }>;
  quotes: Array<{ id: string; authorName: string; content: string; quotedByName: string }>;
  timeline: Array<{ id: string; eventDate: string; title: string; description: string; kind: string }>;
  boosters: Array<{ userId: string; username: string; roleName: string; colorPrimary: string; colorSecondary: string; boostSince: string | null }>;
  boosterPerks: string[];
  guide: {
    rules: Array<{ id: string; number: number; emoji: string; title: string; shortSummary: string; detailText: string }>;
    topics: Array<{ id: string; emoji: string; title: string; category: string; pages: string[] }>;
  };
  commands: Array<{ name: string; description: string; moduleId: string }>;
  birthdays: Array<{ userId: string; displayName: string; birthdayMd: string | null }>;
  badges: Array<{ id: string; emoji: string; name: string; description: string }>;
  passportStamps: Array<{ id: string; emoji: string; name: string; description: string }>;
  avgTicketRating: number | null;
}

export function PublicSitePage({ guildOrSlug }: { guildOrSlug: string }) {
  const [data, setData] = useState<PublicSiteData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [lightMode, setLightMode] = useState(false);
  const [lang, setLang] = useState<"id" | "en">("id");
  const [rulesMode, setRulesMode] = useState<"short" | "detail">("short");
  const [memPolaroid, setMemPolaroid] = useState(false);
  const [inviteBy, setInviteBy] = useState("Temanmu");
  const [randomNote, setRandomNote] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [rulebook, setRulebook] = useState<{
    enabled: boolean;
    maxPoints: number;
    panelFooter: string;
    babs: Array<{ id: string; label: string; description: string }>;
    rules: Array<{
      code: string;
      bab: string;
      babLabel: string;
      pasalTitle: string;
      shortLabel: string;
      summary: string;
      pointsOptions: number[];
      extraNote?: string;
    }>;
    pointTiers: Array<{ minPoints: number; actionLabel: string; resetDays: number | null }>;
  } | null>(null);
  const [ruleBab, setRuleBab] = useState<string>("ALL");

  useEffect(() => {
    fetch(`/api/public/${encodeURIComponent(guildOrSlug)}/site`)
      .then((r) => r.json())
      .then((res) => {
        if (res.error) setError(res.error);
        else setData(res);
      })
      .catch(() => setError("Gagal memuat halaman publik."));
    fetch(`/api/public/${encodeURIComponent(guildOrSlug)}/rulebook`)
      .then((r) => (r.ok ? r.json() : null))
      .then((rb) => {
        if (rb && rb.enabled) setRulebook(rb);
      })
      .catch(() => {});
  }, [guildOrSlug]);

  const accent = data?.brand.primaryColor || "#7C83FD";
  const q = query.trim().toLowerCase();

  const filteredLore = useMemo(
    () => (data?.lore ?? []).filter((l) => !q || l.term.toLowerCase().includes(q) || l.definition.toLowerCase().includes(q)),
    [data, q]
  );
  const filteredCommands = useMemo(
    () => (data?.commands ?? []).filter((c) => !q || c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)),
    [data, q]
  );

  const copyText = async (txt: string, label: string) => {
    await navigator.clipboard.writeText(txt).catch(() => null);
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  };

  const handleKejutan = async (kind: "memory" | "track" | "quote") => {
    const res = await fetch(`/api/public/${encodeURIComponent(guildOrSlug)}/kejutan?kind=${kind}`).then((r) => r.json());
    if (!res.item) {
      setRandomNote("Belum ada konten di kategori ini!");
      return;
    }
    if (kind === "track") setRandomNote(`🎲 Lagu Acak: ${res.item.title} — ${res.item.artist} (oleh ${res.item.authorName})`);
    else if (kind === "quote") setRandomNote(`💬 "${res.item.content}" — ${res.item.authorName}`);
    else setRandomNote(`📸 Kenangan (${res.item.eventTag}): "${res.item.caption}" — oleh ${res.item.authorName}`);
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] p-6 text-center text-zinc-200">
        <div className="max-w-md rounded-2xl border border-white/10 bg-zinc-900/70 p-6">
          <h1 className="text-lg font-bold">Halaman Tidak Tersedia</h1>
          <p className="mt-2 text-sm text-zinc-400">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-sm text-zinc-400">
        <Sparkles className="mr-2 h-4 w-4 animate-pulse text-indigo-400" /> Memuat Etalase Komunitas...
      </div>
    );
  }

  const enabledSections = data.publicSite.sections.filter((s) => s.enabled);
  const bgClass = lightMode ? "bg-zinc-50 text-zinc-900" : "bg-[#09090b] text-zinc-100";
  const cardClass = lightMode
    ? "border-zinc-200 bg-white shadow-sm"
    : "border-white/10 bg-zinc-900/60 backdrop-blur-md";

  return (
    <div className={`min-h-screen transition-colors ${bgClass}`}>
      {/* Maintenance Banner */}
      {data.publicSite.maintenanceBanner.enabled && data.publicSite.maintenanceBanner.text && (
        <div className="bg-amber-500/20 border-b border-amber-400/30 px-4 py-2 text-center text-xs font-semibold text-amber-300">
          ⚠️ {data.publicSite.maintenanceBanner.text}
        </div>
      )}

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/50 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-extrabold text-white"
              style={{ backgroundColor: accent }}
            >
              {data.server.name.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="text-sm font-bold leading-tight">{data.server.name}</div>
              <div className="text-[11px] text-emerald-400">
                ● {data.server.onlineCount} online · {data.server.memberCount} members
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={`/portal?g=${data.guildId}`}
              className="rounded-xl border border-indigo-400/40 bg-indigo-500/20 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/30"
            >
              ✨ {lang === "id" ? "Member Portal" : "Member Portal"}
            </a>
            <button
              onClick={() => setLang((l) => (l === "id" ? "en" : "id"))}
              className="rounded-xl border border-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/10"
            >
              {lang.toUpperCase()}
            </button>
            <button
              onClick={() => setLightMode((m) => !m)}
              className="rounded-xl border border-white/10 p-1.5 hover:bg-white/10"
              title="Dark / Light Mode"
            >
              {lightMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8">
        {/* HERO SECTION */}
        <section className={`relative overflow-hidden rounded-3xl border p-8 ${cardClass}`}>
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-20 blur-[90px]"
            style={{ backgroundColor: accent }}
          />
          <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs">
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
                <span>
                  {data.server.botOnline ? `Bot Online (${data.server.pingMs}ms)` : "Studio Preview Mode"}
                  {data.avgTicketRating ? ` · ⭐ Helpdesk ${data.avgTicketRating}/5` : ""}
                </span>
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{data.server.name}</h1>
              <p className="text-sm leading-relaxed opacity-80">
                {data.publicSite.heroDescription || data.brand.tagline}
              </p>
              <div className="flex flex-wrap gap-2.5 pt-2">
                {data.publicSite.inviteUrl && (
                  <a
                    href={data.publicSite.inviteUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => fetch(`/api/public/${encodeURIComponent(guildOrSlug)}/join-click`, { method: "POST" }).catch(() => null)}
                    className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-lg"
                    style={{ backgroundColor: accent }}
                  >
                    <ExternalLink className="h-4 w-4" /> {lang === "id" ? "Gabung Server Discord" : "Join Discord Server"}
                  </a>
                )}
                <button
                  onClick={() => handleKejutan("memory")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold hover:bg-white/10"
                >
                  <Shuffle className="h-3.5 w-3.5" /> 🎲 Kejutan Kenangan
                </button>
                <button
                  onClick={() => handleKejutan("track")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold hover:bg-white/10"
                >
                  <Music className="h-3.5 w-3.5" /> 🎵 Lagu Acak
                </button>
              </div>
              {randomNote && (
                <div className="mt-2 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3.5 py-2 text-xs font-medium">
                  {randomNote}
                </div>
              )}
            </div>

            {/* Instant Search Bar */}
            <div className="w-full md:w-72">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 opacity-50" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={lang === "id" ? "Cari lore, command, aturan..." : "Search lore, commands, rules..."}
                  className="w-full rounded-xl border border-white/15 bg-black/25 py-2 pl-9 pr-3 text-xs outline-none focus:border-indigo-400"
                />
              </div>
              {data.announcements.communityGoal.enabled && (
                <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span>🎯 {data.announcements.communityGoal.label}</span>
                    <span>
                      {data.server.memberCount}/{data.announcements.communityGoal.targetValue}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, Math.round((data.server.memberCount / data.announcements.communityGoal.targetValue) * 100))}%`,
                        backgroundColor: accent,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* DYNAMIC SECTIONS ORDERED BY ADMIN */}
        {enabledSections.map((sec) => {
          if (sec.id === "giveaways" && data.giveaways.length > 0) {
            return (
              <section key={sec.id} className="space-y-3">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Gift className="h-5 w-5 text-amber-400" /> Giveaway Aktif
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {data.giveaways.map((g) => (
                    <div key={g.id} className={`rounded-2xl border p-4 ${cardClass}`}>
                      <div className="text-sm font-bold">{g.prize}</div>
                      <div className="mt-1 text-xs opacity-70">
                        🏆 {g.winnersCount} pemenang · 🎟️ {g.totalEntries} peserta
                      </div>
                      <div className="mt-2 text-[11px] text-amber-400">Berakhir: {g.endsAt.slice(0, 16).replace("T", " ")}</div>
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          if (sec.id === "memories") {
            return (
              <section key={sec.id} className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold flex items-center gap-2">
                    <Camera className="h-5 w-5 text-pink-400" /> Wall of Memories
                  </h2>
                  <button
                    onClick={() => setMemPolaroid((p) => !p)}
                    className="rounded-lg border border-white/10 px-2.5 py-1 text-xs hover:bg-white/10"
                  >
                    {memPolaroid ? "Mode Grid" : "Mode Polaroid"}
                  </button>
                </div>
                {data.memories.length === 0 ? (
                  <p className="text-xs opacity-60">Belum ada foto kenangan — kirim lewat `/kenangan kirim` atau Member Portal!</p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {data.memories.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-2xl border p-3.5 transition ${cardClass} ${memPolaroid ? "pb-6 shadow-xl" : ""}`}
                      >
                        {m.imageUrl && (
                          <img src={m.imageUrl} alt={m.caption} className="mb-3 h-44 w-full rounded-xl object-cover" />
                        )}
                        <span className="rounded-full bg-pink-500/20 px-2 py-0.5 text-[10px] font-bold text-pink-300">
                          #{m.eventTag}
                        </span>
                        <p className="mt-2 text-sm">{m.caption}</p>
                        <div className="mt-2 text-[11px] opacity-60">
                          Oleh {m.authorName} · {m.createdAt.slice(0, 10)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          }

          if (sec.id === "playlist") {
            return (
              <section key={sec.id} className="grid gap-6 lg:grid-cols-2">
                <div className={`rounded-2xl border p-5 space-y-3 ${cardClass}`}>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Music className="h-4 w-4 text-indigo-400" /> Community Playlist
                  </h2>
                  {data.playlist.length === 0 ? (
                    <p className="text-xs opacity-60">Belum ada lagu di playlist.</p>
                  ) : (
                    data.playlist.slice(0, 6).map((t) => (
                      <a
                        key={t.id}
                        href={t.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 hover:border-indigo-400/50"
                      >
                        <div>
                          <div className="text-sm font-semibold">
                            {t.isFeaturedWeek ? "⭐ " : "🎵 "}
                            {t.title}
                          </div>
                          <div className="text-xs opacity-70">
                            {t.artist} · oleh {t.authorName}
                          </div>
                          {t.note && <div className="mt-1 text-[11px] italic opacity-60">"{t.note}"</div>}
                        </div>
                        <span className="text-xs text-rose-400">❤️ {t.likes.length}</span>
                      </a>
                    ))
                  )}
                </div>

                <div className={`rounded-2xl border p-5 space-y-3 ${cardClass}`}>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-emerald-400" /> Rak Rekomendasi
                  </h2>
                  {data.recs.length === 0 ? (
                    <p className="text-xs opacity-60">Belum ada rekomendasi film/anime/game/buku.</p>
                  ) : (
                    data.recs.slice(0, 6).map((r) => (
                      <div key={r.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold">{r.title}</span>
                          <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            {r.category}
                          </span>
                        </div>
                        {r.note && <p className="mt-1 text-xs opacity-75">{r.note}</p>}
                        <div className="mt-1 text-[11px] opacity-60">Direkomendasikan oleh {r.authorName}</div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            );
          }

          if (sec.id === "shoutouts" && data.shoutouts.length > 0) {
            return (
              <section key={sec.id} className="space-y-3">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Heart className="h-5 w-5 text-rose-400" /> Papan Terima Kasih & Kata Member
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {data.shoutouts.slice(0, 6).map((s) => (
                    <div key={s.id} className={`rounded-2xl border p-4 ${cardClass}`}>
                      <div className="text-xs font-bold text-amber-300">Untuk {s.toUserName}</div>
                      <p className="mt-1.5 text-sm">"{s.message}"</p>
                      <div className="mt-2 text-[11px] opacity-60">— {s.fromUserName}</div>
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          if (sec.id === "lore" && filteredLore.length > 0) {
            return (
              <section key={sec.id} className="space-y-3">
                <h2 className="text-lg font-bold">📖 Kamus & Lore Server</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredLore.slice(0, 9).map((l) => (
                    <div key={l.id} className={`rounded-2xl border p-4 ${cardClass}`}>
                      <div className="font-bold text-sm text-indigo-300">{l.term}</div>
                      <p className="mt-1 text-xs opacity-80">{l.definition}</p>
                      <div className="mt-2 text-[10px] opacity-50">Dicari {l.views}x · oleh {l.authorName}</div>
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          if (sec.id === "boosters") {
            return (
              <section key={sec.id} className={`rounded-2xl border p-6 space-y-4 ${cardClass}`}>
                <h2 className="text-lg font-bold">💎 Hall of Boosters & VIP Perks</h2>
                <div className="flex flex-wrap gap-2">
                  {data.boosterPerks.map((p, i) => (
                    <span key={i} className="rounded-full border border-pink-400/30 bg-pink-500/15 px-3 py-1 text-xs font-medium text-pink-200">
                      ✦ {p}
                    </span>
                  ))}
                </div>
                {data.boosters.length > 0 && (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {data.boosters.map((b) => (
                      <div key={b.userId} className="rounded-xl border border-white/10 bg-white/5 p-3">
                        <div className="text-sm font-bold" style={{ color: b.colorPrimary }}>{b.username || b.userId}</div>
                        <div className="text-xs opacity-75">{b.roleName}</div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          }

          if (sec.id === "rules_guide") {
            return (
              <section key={sec.id} className="grid gap-6 lg:grid-cols-2">
                <div className={`rounded-2xl border p-5 space-y-3 ${cardClass}`}>
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-bold flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-emerald-400" /> Visual Rules
                    </h2>
                    <button
                      onClick={() => setRulesMode((m) => (m === "short" ? "detail" : "short"))}
                      className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px]"
                    >
                      {rulesMode === "short" ? "Lihat Detail" : "Ringkas 30 Detik"}
                    </button>
                  </div>
                  {data.guide.rules.map((r) => (
                    <div key={r.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                      <div className="text-sm font-bold">
                        {r.number}. {r.emoji} {r.title}
                      </div>
                      <p className="mt-1 text-xs opacity-80">{rulesMode === "short" ? r.shortSummary : r.detailText}</p>
                    </div>
                  ))}
                </div>

                <div className={`rounded-2xl border p-5 space-y-3 ${cardClass}`}>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-indigo-400" /> Daftar Command Auto-Sync
                  </h2>
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {filteredCommands.map((c) => (
                      <div key={c.name} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                        <div>
                          <code className="text-xs font-bold text-indigo-300">{c.name}</code>
                          <div className="text-[11px] opacity-75">{c.description}</div>
                        </div>
                        <button
                          onClick={() => copyText(c.name, c.name)}
                          className="rounded-lg border border-white/10 p-1.5 hover:bg-white/10"
                          title="Salin Command"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            );
          }

          if (sec.id === "birthdays_badges") {
            return (
              <section key={sec.id} className="grid gap-6 lg:grid-cols-2">
                <div className={`rounded-2xl border p-5 space-y-2 ${cardClass}`}>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-pink-400" /> Kalender Ulang Tahun
                  </h2>
                  {data.birthdays.length === 0 ? (
                    <p className="text-xs opacity-60">Belum ada member yang mendaftarkan tanggal ulang tahun.</p>
                  ) : (
                    data.birthdays.slice(0, 8).map((b) => (
                      <div key={b.userId} className="flex justify-between rounded-lg bg-white/5 px-3 py-1.5 text-xs">
                        <span>🎂 {b.displayName}</span>
                        <span className="font-mono opacity-75">{b.birthdayMd}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className={`rounded-2xl border p-5 space-y-2 ${cardClass}`}>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Award className="h-4 w-4 text-amber-400" /> Ensiklopedia Badge & Stempel
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {data.badges.map((b) => (
                      <span key={b.id} className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs">
                        {b.emoji} <strong>{b.name}</strong>
                      </span>
                    ))}
                    {data.passportStamps.map((s) => (
                      <span key={s.id} className="rounded-xl border border-amber-400/20 bg-amber-500/10 px-2.5 py-1 text-xs">
                        {s.emoji} {s.name}
                      </span>
                    ))}
                  </div>
                </div>
              </section>
            );
          }

          if (sec.id === "timeline" && data.timeline.length > 0) {
            return (
              <section key={sec.id} className={`rounded-2xl border p-5 space-y-3 ${cardClass}`}>
                <h2 className="text-base font-bold">🗺️ Server Journey Timeline</h2>
                <div className="space-y-3 border-l-2 border-indigo-500/40 pl-4">
                  {data.timeline.map((ev) => (
                    <div key={ev.id}>
                      <div className="text-[11px] font-mono text-indigo-300">{ev.eventDate}</div>
                      <div className="text-sm font-bold">{ev.title}</div>
                      <p className="text-xs opacity-75">{ev.description}</p>
                    </div>
                  ))}
                </div>
              </section>
            );
          }

          return null;
        })}

        {/* Kartu Ajak Teman & Embeddable Widget */}
        <section className={`rounded-2xl border p-5 space-y-4 ${cardClass}`}>
          <h2 className="text-base font-bold flex items-center gap-2">
            <Share2 className="h-4 w-4 text-indigo-400" /> Buat Kartu Ajak Teman & Live Badge
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={inviteBy}
              onChange={(e) => setInviteBy(e.target.value)}
              placeholder="Namamu..."
              className="rounded-xl border border-white/15 bg-black/25 px-3 py-2 text-xs"
            />
            <a
              href={`/api/public/${encodeURIComponent(guildOrSlug)}/invite-card.png?by=${encodeURIComponent(inviteBy)}`}
              download="kartu-ajak-teman.png"
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              ⬇️ Unduh Kartu Ajak Teman (PNG)
            </a>
            <img
              src={`/api/public/${encodeURIComponent(guildOrSlug)}/badge.svg`}
              alt="Live Badge"
              className="h-6"
            />
          </div>
        </section>

        {/* Buku Peraturan & Pasal Resmi (Zero-Hardcode per Server) */}
        {rulebook && rulebook.rules.length > 0 && (
          <section id="pasal" className={`rounded-2xl border p-5 space-y-4 ${cardClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">⚖️ Buku Peraturan & Pasal Resmi</h2>
                <p className="text-xs opacity-70">{rulebook.panelFooter}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setRuleBab("ALL")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    ruleBab === "ALL" ? "bg-indigo-600 text-white" : "bg-white/10 opacity-75"
                  }`}
                >
                  Semua ({rulebook.rules.length})
                </button>
                {rulebook.babs.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setRuleBab(b.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                      ruleBab === b.id ? "bg-indigo-600 text-white" : "bg-white/10 opacity-75"
                    }`}
                  >
                    Bab {b.id}
                  </button>
                ))}
              </div>
            </div>

            {rulebook.pointTiers.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {rulebook.pointTiers.map((t, i) => (
                  <span
                    key={i}
                    className="rounded-lg border border-white/10 bg-black/20 px-2.5 py-1 text-[11px]"
                  >
                    <strong>{t.minPoints} Poin</strong> → {t.actionLabel}{" "}
                    <span className="opacity-60">
                      ({t.resetDays ? `Reset ${t.resetDays}h` : "Permanen"})
                    </span>
                  </span>
                ))}
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              {rulebook.rules
                .filter((r) => (ruleBab === "ALL" || r.bab === ruleBab) && (!q || r.pasalTitle.toLowerCase().includes(q) || r.summary.toLowerCase().includes(q) || r.code.toLowerCase().includes(q)))
                .map((r) => (
                  <div key={r.code} className="rounded-xl border border-white/10 bg-black/20 p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold text-indigo-400">{r.babLabel}</span>
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        {r.pointsOptions.join("–")} Poin
                      </span>
                    </div>
                    <div className="text-xs font-bold">{r.pasalTitle}</div>
                    <p className="text-xs opacity-80 leading-relaxed">{r.summary}</p>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* Arsip Kabar Server */}
        {data.newsArchive.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-bold">📰 Arsip Kabar Server</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {data.newsArchive.map((n) => (
                <div key={n.id} className={`rounded-2xl border p-4 ${cardClass}`}>
                  <div className="text-xs text-indigo-300">{n.createdAt.slice(0, 10)} · {n.kind}</div>
                  <div className="mt-1 text-sm font-bold">{n.title}</div>
                  <p className="mt-1 text-xs opacity-75">{n.summary}</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="mt-12 border-t border-white/10 py-6 text-center text-xs opacity-60">
        {data.publicSite.footerText || `© ${new Date().getFullYear()} ${data.server.name} · Powered by Project Merra`}
      </footer>

      {copied && (
        <div className="fixed bottom-4 right-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xl">
          📋 Disalin: {copied}
        </div>
      )}
    </div>
  );
}
