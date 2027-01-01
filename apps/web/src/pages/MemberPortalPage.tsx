import { useEffect, useState } from "react";
import {
  User,
  Tags,
  Ticket,
  Sparkles,
  Music,
  Send,
  Bell,
  Download,
  RotateCcw,
  FileText,
  Gem,
  Stamp,
  Clock,
  Trophy,
  Radio,
} from "lucide-react";

type PortalTab = "profile" | "leveling" | "music" | "roles" | "tickets" | "creative" | "community" | "submissions" | "prefs";

export function MemberPortalPage({ guildId }: { guildId: string }) {
  const [tab, setTab] = useState<PortalTab>("profile");
  const [toast, setToast] = useState<string | null>(null);

  // Profile & Creative state
  const [profileData, setProfileData] = useState<any>(null);
  const [bio, setBio] = useState("");
  const [signature, setSignature] = useState("");
  const [birthdayMd, setBirthdayMd] = useState("");
  const [cardKey, setCardKey] = useState(0);

  // Phase 3: Leveling + Role Shop Custom Role Web Panel (same UX as Booster Studio!)
  const [levelData, setLevelData] = useState<any>(null);
  const [rsName, setRsName] = useState("✦ Starlight");
  const [rsColor1, setRsColor1] = useState("#7C83FD");
  const [rsColor2, setRsColor2] = useState("#E879F9");
  const [rsPkg, setRsPkg] = useState("28d");

  // Phase 3: Free Music, Personal Prefix, Custom Trigger & Unified Card Style
  const [musicState, setMusicState] = useState<any>(null);
  const [musicQuery, setMusicQuery] = useState("");
  const [personalPrefix, setPersonalPrefix] = useState("");
  const [profileTrigger, setProfileTrigger] = useState("");
  const [radioName, setRadioName] = useState("");
  const [accentColor, setAccentColor] = useState("#7C83FD");
  const [bannerUrl, setBannerUrl] = useState("");
  const [defVol, setDefVol] = useState(80);

  // Roles & Tickets & Status Control
  const [roleHub, setRoleHub] = useState<any>(null);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [ticketsData, setTicketsData] = useState<any>(null);
  const [statusCtrl, setStatusCtrl] = useState<any>(null);
  const [afkReason, setAfkReason] = useState("");

  // Greeting Card Studio & Time Capsule & Submissions
  const [greetTo, setGreetTo] = useState("");
  const [greetMsg, setGreetMsg] = useState("");
  const [greetSticker, setGreetSticker] = useState("🎂");
  const [greetTarget, setGreetTarget] = useState("channel");
  const [greetImg, setGreetImg] = useState<string | null>(null);
  const [capMsg, setCapMsg] = useState("");
  const [capDur, setCapDur] = useState("30d");
  const [boosterData, setBoosterData] = useState<any>(null);
  const [submissions, setSubmissions] = useState<any>(null);

  // Community submit
  const [songTitle, setSongTitle] = useState("");
  const [songArtist, setSongArtist] = useState("");
  const [songUrl, setSongUrl] = useState("");
  const [memCaption, setMemCaption] = useState("");
  const [loreTerm, setLoreTerm] = useState("");
  const [loreDef, setLoreDef] = useState("");

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  const loadPortal = async () => {
    const [p, r, t, s, b, sub, lv, mu] = await Promise.all([
      fetch(`/api/member/${guildId}/profile`, { credentials: "include" }).then((x) => x.json()).catch(() => null),
      fetch(`/api/member/${guildId}/rolehub`, { credentials: "include" }).then((x) => x.json()).catch(() => null),
      fetch(`/api/member/${guildId}/tickets`, { credentials: "include" }).then((x) => x.json()).catch(() => null),
      fetch(`/api/member/${guildId}/status-control`, { credentials: "include" }).then((x) => x.json()).catch(() => null),
      fetch(`/api/member/${guildId}/booster`, { credentials: "include" }).then((x) => x.json()).catch(() => null),
      fetch(`/api/member/${guildId}/my-submissions`, { credentials: "include" }).then((x) => x.json()).catch(() => null),
      fetch(`/api/member/${guildId}/leveling`, { credentials: "include" }).then((x) => x.json()).catch(() => null),
      fetch(`/api/member/${guildId}/music/state`, { credentials: "include" }).then((x) => x.json()).catch(() => null),
    ]);
    if (p?.profile) {
      setProfileData(p);
      setBio(p.profile.bio || "");
      setSignature(p.profile.customSignature || "");
      setBirthdayMd(p.profile.birthdayMd || "");
    }
    if (lv) {
      setLevelData(lv);
      if (lv.customRole) {
        setRsName(lv.customRole.roleName || "✦ Starlight");
        setRsColor1(lv.customRole.colorPrimary || "#7C83FD");
        setRsColor2(lv.customRole.colorSecondary || "#E879F9");
      }
    }
    if (mu) {
      setMusicState(mu);
      if (mu.prefs) {
        setPersonalPrefix(mu.prefs.personalPrefix || "");
        setProfileTrigger(mu.prefs.profileTrigger || "");
        setRadioName(mu.prefs.radioName || "");
        setAccentColor(mu.prefs.accentColor || "#7C83FD");
        setBannerUrl(mu.prefs.bannerUrl || "");
        setDefVol(mu.prefs.defaultVolume ?? 80);
      }
    }
    if (r) {
      setRoleHub(r);
      const owned: string[] = [];
      for (const g of r.groups ?? []) {
        for (const it of g.items ?? []) {
          if (it.hasRole && it.roleId) owned.push(it.roleId);
        }
      }
      setSelectedRoles(owned);
    }
    if (t) setTicketsData(t);
    if (s) setStatusCtrl(s);
    if (b) setBoosterData(b);
    if (sub) setSubmissions(sub);
  };

  useEffect(() => {
    void loadPortal();
  }, [guildId]);

  const saveProfile = async () => {
    const res = await fetch(`/api/member/${guildId}/profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ bio, customSignature: signature, birthdayMd: birthdayMd || null }),
    }).then((r) => r.json());
    if (res.ok) {
      setCardKey((k) => k + 1);
      notify("✅ Profil tersimpan & Kartu Canvas diperbarui!");
    } else notify(res.error || "Gagal menyimpan profil");
  };

  const resetProfile = async () => {
    await fetch(`/api/member/${guildId}/profile/reset`, { method: "POST", credentials: "include" });
    setBio("");
    setSignature("");
    setCardKey((k) => k + 1);
    notify("🔄 Kustomisasi profil dikembalikan ke default!");
  };

  const saveRolesBatch = async () => {
    const res = await fetch(`/api/member/${guildId}/rolehub/batch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ roleIds: selectedRoles }),
    }).then((r) => r.json());
    notify(res.ok ? "✅ Semua pilihan role berhasil disimpan sekaligus!" : res.error || "Gagal menyimpan role");
  };

  const openTicket = async (categoryId: string) => {
    const res = await fetch(`/api/member/${guildId}/tickets/open`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ categoryId }),
    }).then((r) => r.json());
    if (res.ok) {
      notify("🎫 Tiket langsung terbuka tanpa ribet!");
      void loadPortal();
    } else notify(res.error || "Gagal membuka tiket");
  };

  const toggleAfk = async (clear = false) => {
    await fetch(`/api/member/${guildId}/status-control/afk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(clear ? { clear: true } : { mode: "afk", reason: afkReason || "Sedang AFK" }),
    });
    notify(clear ? "✅ Status AFK dimatikan!" : "🌙 Status AFK aktif!");
    void loadPortal();
  };

  const sendGreeting = async () => {
    const res = await fetch(`/api/member/${guildId}/greeting`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ recipientName: greetTo, message: greetMsg, sticker: greetSticker, target: greetTarget }),
    }).then((r) => r.json());
    if (res.ok) {
      setGreetImg(res.imageDataUrl);
      notify("💌 Kartu Ucapan berhasil dibuat & dikirim!");
    } else notify(res.error || "Gagal membuat kartu ucapan");
  };

  const createCapsule = async () => {
    const res = await fetch(`/api/member/${guildId}/capsules`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ message: capMsg, duration: capDur }),
    }).then((r) => r.json());
    if (res.ok) {
      setCapMsg("");
      notify("⏳ Kapsul Waktu terkunci!");
      void loadPortal();
    } else notify(res.error || "Gagal membuat kapsul");
  };

  const nav: Array<[PortalTab, string, typeof User]> = [
    ["profile", "Profil & ID", User],
    ["leveling", "Level & Role Shop", Trophy],
    ["music", "Music & Prefix", Radio],
    ["roles", "Role Hub", Tags],
    ["tickets", "Butuh Bantuan?", Ticket],
    ["creative", "Twibbon & Ucapan", Sparkles],
    ["community", "Playlist & Kirim", Music],
    ["submissions", "📝 Kirimanku", FileText],
    ["prefs", "Notifikasi & AFK", Bell],
  ];

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0b0c10]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-sm font-extrabold text-white">
              M
            </div>
            <div>
              <div className="text-sm font-bold text-white">Member Portal</div>
              <div className="text-[11px] text-zinc-400">Self-Service & Creative Studios</div>
            </div>
          </div>
          <div className="flex gap-2">
            <a href={`/s/${guildId}`} className="rounded-xl border border-white/10 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10">
              🌐 Halaman Publik
            </a>
            <a href="/" className="rounded-xl border border-white/10 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10">
              ⚙️ Admin Studio
            </a>
          </div>
        </div>
        <div className="mx-auto flex max-w-5xl gap-1.5 overflow-x-auto px-4 pb-3">
          {nav.map(([k, label, Icon]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                tab === k ? "bg-indigo-600 text-white" : "border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        {tab === "profile" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h2 className="text-base font-bold">🪪 Edit Profil, Bio & Ulang Tahun</h2>
              <div>
                <label className="text-xs text-zinc-400">Bio Singkat ({bio.length}/280)</label>
                <textarea
                  rows={3}
                  maxLength={280}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Custom Signature ({signature.length}/100)</label>
                <input
                  maxLength={100}
                  value={signature}
                  onChange={(e) => setSignature(e.target.value)}
                  placeholder="Create softly, stay kind ✦"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Tanggal Ulang Tahun (MM-DD, opsional)</label>
                <input
                  value={birthdayMd}
                  onChange={(e) => setBirthdayMd(e.target.value)}
                  placeholder="08-17"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="flex gap-2 pt-1">
                <button onClick={saveProfile} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500">
                  Simpan Profil
                </button>
                <button
                  onClick={resetProfile}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/10"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Default
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-4">
                <div className="mb-2 text-xs font-semibold text-zinc-400">Live Preview Kartu Profil</div>
                <img
                  src={`/api/member/${guildId}/profile/card.png?v=${cardKey}`}
                  alt="Profile Card"
                  className="w-full rounded-xl border border-white/10"
                />
              </div>
              <div className="flex gap-2">
                <a
                  href={`/api/member/${guildId}/profile/card.png?mode=id`}
                  download="member-id.png"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" /> Unduh Member ID Card
                </a>
                <a
                  href={`/api/member/${guildId}/passport/card.png`}
                  download="passport-book.png"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <Stamp className="h-3.5 w-3.5" /> Unduh Paspor Event
                </a>
              </div>
            </div>
          </div>
        )}

        {tab === "leveling" && (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
                <h2 className="text-base font-bold">📊 3-Track Rank Card & Streaks</h2>
                <img
                  src={`/api/member/${guildId}/leveling/rank.png?v=${cardKey}`}
                  alt="Rank Card"
                  className="w-full rounded-xl border border-white/10"
                />
                <div className="flex flex-wrap gap-2 text-xs text-zinc-300">
                  <span className="rounded-lg bg-white/5 px-2.5 py-1">🪙 Saldo: <strong>{levelData?.stats?.levelPoints ?? 0} Level Points</strong></span>
                  <span className="rounded-lg bg-white/5 px-2.5 py-1">🔥 Daily Streak: <strong>{levelData?.stats?.dailyStreak ?? 0} hari</strong></span>
                  <span className="rounded-lg bg-white/5 px-2.5 py-1">🎙️ Voice: <strong>{levelData?.stats?.voiceMinutes ?? 0} menit</strong></span>
                </div>
              </div>

              {/* Level Points Custom Role Shop Web Panel (exact parity with Booster Studio!) */}
              <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
                <h2 className="text-base font-bold">🛍️ Panel Custom Role (Level Points)</h2>
                <p className="text-xs text-zinc-400">
                  Sama seperti Booster Studio — beli/perpanjang Custom Role 2-warna menggunakan Level Points yang kamu kumpulkan dari Chat & Voice!
                </p>
                <div className="grid gap-2.5">
                  <input value={rsName} onChange={(e) => setRsName(e.target.value)} placeholder="Nama Custom Role..." className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white" />
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-zinc-400">
                      Warna Utama
                      <input type="color" value={rsColor1} onChange={(e) => setRsColor1(e.target.value)} className="mt-1 h-9 w-full rounded-lg bg-zinc-950" />
                    </label>
                    <label className="text-xs text-zinc-400">
                      Warna Kedua (Gradasi)
                      <input type="color" value={rsColor2} onChange={(e) => setRsColor2(e.target.value)} className="mt-1 h-9 w-full rounded-lg bg-zinc-950" />
                    </label>
                  </div>
                  <select value={rsPkg} onChange={(e) => setRsPkg(e.target.value)} className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white">
                    {(levelData?.packages ?? []).map((p: any) => (
                      <option key={p.id} value={p.id}>
                        {p.label} — {p.costPoints} Poin ({p.days} hari)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    onClick={async () => {
                      const res = await fetch(`/api/member/${guildId}/roleshop/buy`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        credentials: "include",
                        body: JSON.stringify({ packageId: rsPkg, roleName: rsName, colorPrimary: rsColor1, colorSecondary: rsColor2 }),
                      }).then((r) => r.json());
                      if (res.ok) {
                        notify(`🎉 Custom Role aktif! Sisa saldo: ${res.balance} poin.`);
                        void loadPortal();
                      } else notify(res.error || "Gagal membeli Custom Role");
                    }}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    Beli / Perpanjang
                  </button>
                  {levelData?.customRole?.active && (
                    <button
                      onClick={async () => {
                        const res = await fetch(`/api/member/${guildId}/roleshop/edit`, {
                          method: "PUT",
                          headers: { "Content-Type": "application/json" },
                          credentials: "include",
                          body: JSON.stringify({ roleName: rsName, colorPrimary: rsColor1, colorSecondary: rsColor2 }),
                        }).then((r) => r.json());
                        notify(res.ok ? "✅ Custom Role berhasil diperbarui!" : res.error || "Gagal edit");
                      }}
                      className="rounded-xl border border-white/15 px-3.5 py-2 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      Simpan Perubahan Warna/Nama
                    </button>
                  )}
                </div>
                {levelData?.customRole?.active && (
                  <div className="text-[11px] text-emerald-300">
                    ✨ Aktif sampai: {String(levelData.customRole.expiresAt).slice(0, 10)}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "music" && (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Web Queue Remote Player (100% Free) */}
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h2 className="text-base font-bold">📻 Web Queue & 24/7 Radio (100% Gratis)</h2>
              <img
                src={`/api/member/${guildId}/music/nowplaying.png?v=${cardKey}`}
                alt="Now Playing"
                className="w-full rounded-xl border border-white/10"
              />
              <div className="flex gap-2">
                <input
                  value={musicQuery}
                  onChange={(e) => setMusicQuery(e.target.value)}
                  placeholder="Judul lagu atau link Spotify/YouTube..."
                  className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
                <button
                  onClick={async () => {
                    const res = await fetch(`/api/member/${guildId}/music/control`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      credentials: "include",
                      body: JSON.stringify({ action: "enqueue", query: musicQuery }),
                    }).then((r) => r.json());
                    if (res.ok) {
                      setMusicQuery("");
                      setCardKey((k) => k + 1);
                      notify("🎵 Lagu masuk antrean!");
                      void loadPortal();
                    } else notify(res.error || "Gagal");
                  }}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  Putar
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["previous", "⏮️ Prev"],
                    ["toggle", "⏯️ Play/Pause"],
                    ["skip", "⏭️ Skip"],
                    ["shuffle", "🔀 Shuffle"],
                    ["loop", `🔁 Loop (${musicState?.session?.loopMode || "off"})`],
                    ["autoplay", `✨ Autoplay (${musicState?.session?.autoplay ? "ON" : "OFF"})`],
                    ["247", `♾️ 24/7 (${musicState?.session?.is247 ? "ON" : "OFF"})`],
                    ["stop", "⏹️ Stop"],
                  ] as const
                ).map(([act, lbl]) => (
                  <button
                    key={act}
                    onClick={async () => {
                      await fetch(`/api/member/${guildId}/music/control`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        credentials: "include",
                        body: JSON.stringify({ action: act }),
                      });
                      setCardKey((k) => k + 1);
                      void loadPortal();
                    }}
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs hover:bg-white/10"
                  >
                    {lbl}
                  </button>
                ))}
                <button
                  onClick={async () => {
                    await fetch(`/api/member/${guildId}/music/control`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      credentials: "include",
                      body: JSON.stringify({ action: "sleep", minutes: 30 }),
                    });
                    notify("🌙 Sleep Timer disetel 30 menit!");
                  }}
                  className="rounded-xl border border-indigo-400/20 bg-indigo-500/10 px-3 py-1.5 text-xs text-indigo-200 hover:bg-indigo-500/20"
                >
                  🌙 Sleep 30m
                </button>
                <button
                  onClick={async () => {
                    const res = await fetch(`/api/member/${guildId}/music/lyrics`, { credentials: "include" }).then((r) => r.json());
                    if (res.ok && res.lyrics) {
                      notify(`📝 ${res.lyrics.title} — ${res.lyrics.artist}\n${String(res.lyrics.lyrics).slice(0, 140)}...`);
                    } else {
                      notify(res.error || "Lirik tidak ditemukan.");
                    }
                  }}
                  className="rounded-xl border border-sky-400/20 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200 hover:bg-sky-500/20"
                >
                  📝 Lirik
                </button>
              </div>
            </div>

            {/* Free Personal Prefix, Custom Chat Trigger & Unified Profile Card Style */}
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h2 className="text-base font-bold">🎨 Prefix Pribadi, Trigger & Gaya Kartu (100% Gratis)</h2>
              <p className="text-xs text-zinc-400">
                Pengaturan di sini otomatis menyatu dengan **Kartu Profil Utama** dan **Panel Player Musik** milikmu!
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs text-zinc-400">Prefix Pribadi (Server: {musicState?.serverDefaultPrefix || "m!"})</label>
                  <input value={personalPrefix} onChange={(e) => setPersonalPrefix(e.target.value)} placeholder="misal: z! atau ." maxLength={8} className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white" />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Custom Chat Trigger Kartu</label>
                  <input value={profileTrigger} onChange={(e) => setProfileTrigger(e.target.value)} placeholder="misal: namaku" maxLength={24} className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs text-zinc-400">Nama Radio Pribadi</label>
                  <input value={radioName} onChange={(e) => setRadioName(e.target.value)} placeholder="misal: Naya FM" maxLength={32} className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white" />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Volume Awal (1–150%)</label>
                  <input type="number" min={1} max={150} value={defVol} onChange={(e) => setDefVol(Number(e.target.value) || 80)} className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-xs text-zinc-400">Warna Aksen</label>
                  <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="mt-1 h-9 w-full rounded-lg bg-zinc-950" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs text-zinc-400">URL Banner Kartu Profil (opsional)</label>
                  <input value={bannerUrl} onChange={(e) => setBannerUrl(e.target.value)} placeholder="https://..." className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white" />
                </div>
              </div>
              <button
                onClick={async () => {
                  const res = await fetch(`/api/member/${guildId}/music/prefs`, {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({ personalPrefix, profileTrigger, radioName, defaultVolume: defVol, accentColor, bannerUrl }),
                  }).then((r) => r.json());
                  if (res.ok) {
                    setCardKey((k) => k + 1);
                    notify("🎨 Gaya Kartu Profil, Prefix Pribadi & Radio tersimpan!");
                  }
                }}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Simpan Gaya & Prefix Pribadi
              </button>
            </div>
          </div>
        )}

        {tab === "roles" && (
          <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">🎭 Self-Role Hub (Batch Save)</h2>
                <p className="text-xs text-zinc-400">Centang semua role yang kamu inginkan, lalu klik 1 tombol Simpan.</p>
              </div>
              <button onClick={saveRolesBatch} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500">
                Simpan Semua Role
              </button>
            </div>
            {(roleHub?.groups ?? []).map((g: any) => (
              <div key={g.id} className="rounded-xl border border-white/10 bg-zinc-950/60 p-4 space-y-2">
                <div className="text-sm font-bold">{g.title}</div>
                <div className="flex flex-wrap gap-2">
                  {(g.items ?? []).map((it: any) => {
                    const checked = selectedRoles.includes(it.roleId);
                    return (
                      <button
                        key={it.id}
                        onClick={() =>
                          setSelectedRoles((prev) =>
                            checked ? prev.filter((x) => x !== it.roleId) : [...prev, it.roleId]
                          )
                        }
                        className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                          checked
                            ? "border-indigo-400 bg-indigo-500/25 text-white"
                            : "border-white/10 bg-white/5 text-zinc-300"
                        }`}
                      >
                        {it.rawEmoji} {it.label} ({it.memberCount})
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "tickets" && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h2 className="text-base font-bold">🎫 Butuh Bantuan? Buka Tiket 1-Klik</h2>
              <p className="text-xs text-zinc-400">Tanpa formulir ribet — klik kategori di bawah dan ruang tiket langsung dibuka!</p>
              <div className="flex flex-wrap gap-2.5">
                {(ticketsData?.categories ?? []).map((cat: any) => (
                  <button
                    key={cat.id}
                    onClick={() => openTicket(cat.id)}
                    className="rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-4 py-2.5 text-xs font-semibold text-indigo-100 hover:bg-indigo-500/25"
                  >
                    {cat.emoji} {cat.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h3 className="text-sm font-bold">📜 Riwayat Tiket & Web Transcript</h3>
              {(ticketsData?.tickets ?? []).length === 0 ? (
                <p className="text-xs text-zinc-400">Belum ada tiket.</p>
              ) : (
                (ticketsData?.tickets ?? []).map((t: any) => (
                  <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-950/60 p-3 text-xs">
                    <div>
                      <strong>Tiket #{String(t.ticketNumber).padStart(4, "0")}</strong> · <span className="uppercase text-indigo-300">{t.status}</span>
                    </div>
                    <div className="flex gap-2">
                      <a href={`/api/member/${guildId}/tickets/${t.id}/transcript?format=html`} target="_blank" rel="noreferrer" className="rounded-lg border border-white/10 px-2.5 py-1 hover:bg-white/10">
                        🖨️ Baca / PDF
                      </a>
                      <a href={`/api/member/${guildId}/tickets/${t.id}/transcript?format=txt`} className="rounded-lg border border-white/10 px-2.5 py-1 hover:bg-white/10">
                        .TXT
                      </a>
                      <a href={`/api/member/${guildId}/tickets/${t.id}/transcript?format=md`} className="rounded-lg border border-white/10 px-2.5 py-1 hover:bg-white/10">
                        .MD
                      </a>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === "creative" && (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Twibbon HD Download */}
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h2 className="text-base font-bold">🖼️ Twibbon Avatar Frame (Download HD)</h2>
              <img src={`/api/member/${guildId}/twibbon/default.png`} alt="Twibbon" className="mx-auto h-52 w-52 rounded-2xl border border-white/10" />
              <div className="text-center">
                <a
                  href={`/api/member/${guildId}/twibbon/default.png`}
                  download="twibbon-hd.png"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  <Download className="h-3.5 w-3.5" /> Unduh Twibbon HD (PNG)
                </a>
              </div>
            </div>

            {/* Greeting Card Studio */}
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h2 className="text-base font-bold">💌 Studio Kartu Ucapan Berstiker</h2>
              <input value={greetTo} onChange={(e) => setGreetTo(e.target.value)} placeholder="Nama Penerima..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white" />
              <textarea value={greetMsg} onChange={(e) => setGreetMsg(e.target.value)} rows={3} placeholder="Tulis ucapan hangatmu..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white" />
              <div className="flex gap-2">
                <input value={greetSticker} onChange={(e) => setGreetSticker(e.target.value)} className="w-16 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-center text-sm" />
                <select value={greetTarget} onChange={(e) => setGreetTarget(e.target.value)} className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white">
                  <option value="channel">🎂 Channel Ultah / Ucapan</option>
                  <option value="dm">📩 Direct DM Penerima</option>
                  <option value="both">✨ Keduanya (DM + Channel)</option>
                </select>
                <button onClick={sendGreeting} className="rounded-xl bg-pink-600 px-4 py-2 text-xs font-semibold text-white hover:bg-pink-500">
                  Kirim
                </button>
              </div>
              {greetImg && <img src={greetImg} alt="Greeting" className="w-full rounded-xl border border-white/10" />}
            </div>

            {/* Time Capsule */}
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h2 className="text-base font-bold flex items-center gap-2"><Clock className="h-4 w-4 text-sky-400" /> Kapsul Waktu</h2>
              <textarea value={capMsg} onChange={(e) => setCapMsg(e.target.value)} rows={3} placeholder="Pesan untuk dirimu di masa depan..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white" />
              <div className="flex gap-2">
                <select value={capDur} onChange={(e) => setCapDur(e.target.value)} className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white">
                  <option value="30d">30 Hari</option>
                  <option value="90d">3 Bulan</option>
                  <option value="180d">6 Bulan</option>
                  <option value="365d">1 Tahun</option>
                </select>
                <button onClick={createCapsule} className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500">
                  Kunci Kapsul
                </button>
              </div>
            </div>

            {/* Booster Status */}
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-2">
              <h2 className="text-base font-bold flex items-center gap-2"><Gem className="h-4 w-4 text-pink-400" /> Booster Studio</h2>
              {boosterData?.booster ? (
                <div className="text-xs text-zinc-300 space-y-1">
                  <div>Role: <strong style={{ color: boosterData.booster.colorPrimary }}>{boosterData.booster.roleName}</strong></div>
                  <div>Auto-React: {boosterData.booster.autoReactEmoji || "Belum diatur"}</div>
                </div>
              ) : (
                <p className="text-xs text-zinc-400">Gunakan `/booster setup` di Discord atau boost server untuk membuka Custom Role 2-Warna!</p>
              )}
            </div>
          </div>
        )}

        {tab === "community" && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-4 space-y-2.5">
              <h3 className="text-sm font-bold">🎵 Kirim Lagu ke Playlist</h3>
              <input value={songTitle} onChange={(e) => setSongTitle(e.target.value)} placeholder="Judul lagu..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs" />
              <input value={songArtist} onChange={(e) => setSongArtist(e.target.value)} placeholder="Artis..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs" />
              <input value={songUrl} onChange={(e) => setSongUrl(e.target.value)} placeholder="Link Spotify / YouTube..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs" />
              <button
                onClick={async () => {
                  const res = await fetch(`/api/member/${guildId}/playlist`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({ title: songTitle, artist: songArtist, url: songUrl }),
                  }).then((r) => r.json());
                  if (res.ok) {
                    setSongTitle("");
                    setSongArtist("");
                    setSongUrl("");
                    notify("🎵 Lagu ditambahkan ke Playlist!");
                    void loadPortal();
                  } else notify(res.error || "Gagal");
                }}
                className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white"
              >
                <Send className="mr-1 inline h-3 w-3" /> Kirim Lagu
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-4 space-y-2.5">
              <h3 className="text-sm font-bold">📸 Kirim Wall of Memories</h3>
              <textarea value={memCaption} onChange={(e) => setMemCaption(e.target.value)} rows={4} placeholder="Cerita singkat kenanganmu..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs" />
              <button
                onClick={async () => {
                  const res = await fetch(`/api/member/${guildId}/memories`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({ caption: memCaption }),
                  }).then((r) => r.json());
                  if (res.ok) {
                    setMemCaption("");
                    notify("📸 Kenangan dikirim ke antrean Admin Inbox!");
                    void loadPortal();
                  } else notify(res.error || "Gagal");
                }}
                className="w-full rounded-xl bg-pink-600 py-2 text-xs font-semibold text-white"
              >
                Kirim Kenangan
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-4 space-y-2.5">
              <h3 className="text-sm font-bold">📖 Usul Kamus Lore</h3>
              <input value={loreTerm} onChange={(e) => setLoreTerm(e.target.value)} placeholder="Istilah khas server..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs" />
              <textarea value={loreDef} onChange={(e) => setLoreDef(e.target.value)} rows={3} placeholder="Arti / sejarah istilah..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs" />
              <button
                onClick={async () => {
                  const res = await fetch(`/api/member/${guildId}/lore`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                    body: JSON.stringify({ term: loreTerm, definition: loreDef }),
                  }).then((r) => r.json());
                  if (res.ok) {
                    setLoreTerm("");
                    setLoreDef("");
                    notify("📖 Usulan kamus dikirim!");
                    void loadPortal();
                  } else notify(res.error || "Gagal");
                }}
                className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white"
              >
                Usulkan Istilah
              </button>
            </div>
          </div>
        )}

        {tab === "submissions" && (
          <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
            <h2 className="text-base font-bold">📝 Kirimanku (Kenangan, Lagu, Kamus & Wishlist)</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {(submissions?.memories ?? []).map((m: any) => (
                <div key={m.id} className="rounded-xl border border-white/10 bg-zinc-950/60 p-3 text-xs">
                  📸 <strong>{m.eventTag}</strong> ({m.status}): {m.caption}
                </div>
              ))}
              {(submissions?.tracks ?? []).map((t: any) => (
                <div key={t.id} className="rounded-xl border border-white/10 bg-zinc-950/60 p-3 text-xs">
                  🎵 <strong>{t.title}</strong> — {t.artist}
                </div>
              ))}
              {(submissions?.lore ?? []).map((l: any) => (
                <div key={l.id} className="rounded-xl border border-white/10 bg-zinc-950/60 p-3 text-xs">
                  📖 <strong>{l.term}</strong> ({l.status})
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "prefs" && (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h2 className="text-base font-bold">🌙 Kontrol Cepat AFK / Hiatus</h2>
              <div className="text-xs text-zinc-400">
                Status saat ini: <strong className="text-white">{statusCtrl?.afk ? `${statusCtrl.afk.mode.toUpperCase()} — ${statusCtrl.afk.reason}` : "Aktif"}</strong>
              </div>
              <input value={afkReason} onChange={(e) => setAfkReason(e.target.value)} placeholder="Alasan AFK..." className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs" />
              <div className="flex gap-2">
                <button onClick={() => toggleAfk(false)} className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white">Aktifkan AFK</button>
                <button onClick={() => toggleAfk(true)} className="rounded-xl border border-white/10 px-3.5 py-2 text-xs text-zinc-300">Matikan AFK</button>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-3">
              <h2 className="text-base font-bold">📬 Fallback Inbox (Jika DM Tertutup)</h2>
              {(statusCtrl?.prefs?.fallbackInbox ?? []).length === 0 ? (
                <p className="text-xs text-zinc-400">Tidak ada pesan cadangan di inbox.</p>
              ) : (
                (statusCtrl?.prefs?.fallbackInbox ?? []).map((fb: any) => (
                  <div key={fb.id} className="rounded-xl border border-white/10 bg-zinc-950/60 p-3 text-xs">
                    <div className="font-bold text-indigo-300">{fb.title}</div>
                    <p className="mt-0.5 text-zinc-300">{fb.content}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-white/15 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-white shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
