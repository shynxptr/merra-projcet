import { useEffect, useState } from "react";
import {
  Users,
  UserPlus,
  Handshake,
  Share2,
  Send,
  Plus,
  Trash2,
  CheckCircle2,
  Download,
  RefreshCw,
  Megaphone,
  MessageSquare,
} from "lucide-react";
import type { GuildConfig, RecruitmentDivision } from "@merra/shared";
import type { DiscordMeta } from "../lib/api.js";
import { SubTabs } from "../components/SubTabs.js";

interface Props {
  guildId: string;
  config: GuildConfig;
  discordMeta: DiscordMeta;
  onChange: (next: GuildConfig) => void;
  onNotify: (msg: string) => void;
}

type SubKey = "staff" | "oprec" | "partners" | "invites";

export function StaffOpsTab({ guildId, config, discordMeta, onChange, onNotify }: Props) {
  const [sub, setSub] = useState<SubKey>("staff");
  const [deployCh, setDeployCh] = useState(discordMeta.channels[0]?.id || "");

  // Live API states
  const [staffData, setStaffData] = useState<any>(null);
  const [oprecApps, setOprecApps] = useState<any[]>([]);
  const [partners, setPartners] = useState<any[]>([]);
  const [aspirations, setAspirations] = useState<any[]>([]);
  const [inviteData, setInviteData] = useState<{ leaderboard: any[]; campaigns: any[] }>({
    leaderboard: [],
    campaigns: [],
  });

  // Partner Quick Add & Broadcast
  const [pName, setPName] = useState("");
  const [pPicId, setPPicId] = useState("");
  const [pPicName, setPPicName] = useState("");
  const [pInvite, setPInvite] = useState("");
  const [pTags, setPTags] = useState("");
  const [bcTitle, setBcTitle] = useState("");
  const [bcMsg, setBcMsg] = useState("");
  const [bcTag, setBcTag] = useState("");
  const [anonReplies, setAnonReplies] = useState<Record<number, string>>({});

  // Invite Campaign Quick Add
  const [campCode, setCampCode] = useState("");
  const [campLabel, setCampLabel] = useState("");
  const [campSource, setCampSource] = useState("TikTok");

  const stCfg = config.phase4.stafftrack;
  const rcCfg = config.phase4.recruitment;
  const ptCfg = config.phase4.partnership;
  const invCfg = config.phase4.invites;

  const updatePhase4 = (patch: Partial<GuildConfig["phase4"]>) => {
    onChange({ ...config, phase4: { ...config.phase4, ...patch } });
  };

  async function refreshAll() {
    try {
      const [sRes, oRes, pRes, aRes, iRes] = await Promise.all([
        fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/staff-summary`, { credentials: "include" }),
        fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/oprec`, { credentials: "include" }),
        fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/partners`, { credentials: "include" }),
        fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/aspirations`, { credentials: "include" }),
        fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/invites`, { credentials: "include" }),
      ]);
      if (sRes.ok) setStaffData(await sRes.json());
      if (oRes.ok) setOprecApps((await oRes.json()).applications ?? []);
      if (pRes.ok) setPartners((await pRes.json()).partners ?? []);
      if (aRes.ok) setAspirations((await aRes.json()).aspirations ?? []);
      if (iRes.ok) setInviteData(await iRes.json());
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    void refreshAll();
  }, [guildId]);

  useEffect(() => {
    if (!deployCh && discordMeta.channels[0]) setDeployCh(discordMeta.channels[0].id);
  }, [discordMeta.channels]);

  async function deployPanel(endpoint: string, label: string) {
    if (!deployCh) return onNotify("Pilih channel Discord dulu.");
    const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ channelId: deployCh }),
    });
    const data = await res.json();
    if (res.ok) onNotify(`${label} (Components V2) berhasil dikirim ke Discord!`);
    else onNotify(data.error || "Gagal mengirim panel.");
  }

  async function addPartner() {
    if (!pName.trim() || !pPicId.trim()) return onNotify("Nama server & PIC ID wajib diisi.");
    const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/partners`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        serverName: pName.trim(),
        picUserId: pPicId.trim(),
        picUsername: pPicName.trim() || pPicId.trim(),
        inviteLink: pInvite.trim(),
        tags: pTags.split(",").map((s) => s.trim()).filter(Boolean),
        status: "active",
      }),
    });
    if (res.ok) {
      setPName("");
      setPPicId("");
      setPPicName("");
      setPInvite("");
      setPTags("");
      onNotify("Partner berhasil ditambahkan!");
      void refreshAll();
    }
  }

  async function sendBroadcast() {
    if (!bcMsg.trim()) return onNotify("Isi pesan broadcast dulu.");
    const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/partners/broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ title: bcTitle, message: bcMsg, tag: bcTag }),
    });
    const data = await res.json();
    if (res.ok) {
      setBcMsg("");
      onNotify(`Broadcast terkirim: ${data.sent}/${data.total} berhasil (${data.failed} gagal).`);
    } else onNotify(data.error || "Broadcast gagal.");
  }

  async function replyAspiration(id: number) {
    const text = (anonReplies[id] || "").trim();
    if (!text) return;
    const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/aspirations/${id}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ text }),
    });
    if (res.ok) {
      setAnonReplies((prev) => ({ ...prev, [id]: "" }));
      onNotify(`Balasan anonim #${id} terkirim ke DM member!`);
      void refreshAll();
    }
  }

  const maxHeat = Math.max(
    1,
    ...((staffData?.heatmap ?? []) as Array<{ memberMsgs: number }>).map((h) => h.memberMsgs)
  );

  return (
    <div className="space-y-6">
      <div className="studio-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <h2 className="text-base font-bold text-white">Staff Ops, Oprec, Humas & Invite Growth</h2>
          <p className="text-xs text-zinc-400">
            Zero-Hardcode per server — semua panel Discord tampil modern menggunakan Components V2.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={deployCh}
            onChange={(e) => setDeployCh(e.target.value)}
            className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white"
          >
            <option value="">— Channel Deploy Panel —</option>
            {discordMeta.channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                #{ch.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      <SubTabs
        active={sub}
        onChange={(k) => setSub(k as SubKey)}
        items={[
          { key: "staff", label: "Staff & Kehadiran", badge: staffData?.staff?.length ?? 0, icon: <Users className="h-3.5 w-3.5" /> },
          { key: "oprec", label: "Open Recruitment", badge: oprecApps.length, icon: <UserPlus className="h-3.5 w-3.5" /> },
          { key: "partners", label: "Humas, Partner & Anon", badge: partners.length, icon: <Handshake className="h-3.5 w-3.5" /> },
          { key: "invites", label: "Invite Tracker", badge: inviteData.leaderboard.length, icon: <Share2 className="h-3.5 w-3.5" /> },
        ]}
      />

      {/* ================= SUB 1: STAFF & KEHADIRAN (WAVE 4B) ================= */}
      {sub === "staff" && (
        <div className="space-y-5">
          <div className="studio-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Pengaturan Hybrid Attendance & Filter Chat</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void deployPanel("staff-hub/send", "Staff Operations Hub")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
                >
                  <Send className="h-3.5 w-3.5" /> Kirim Staff Hub V2
                </button>
                <a
                  href={`/api/guilds/${encodeURIComponent(guildId)}/ops/staff-logs/export.csv`}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300"
                >
                  <Download className="h-3.5 w-3.5" /> Export Bukti CSV
                </a>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Target Chat Harian (0 = Tanpa Target)</label>
                <input
                  type="number"
                  min={0}
                  value={stCfg.defaultDailyChatTarget}
                  onChange={(e) =>
                    updatePhase4({ stafftrack: { ...stCfg, defaultDailyChatTarget: Math.max(0, Number(e.target.value) || 0) } })
                  }
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Minimal Kata Valid / Pesan</label>
                <input
                  type="number"
                  min={1}
                  value={stCfg.minWords}
                  onChange={(e) =>
                    updatePhase4({ stafftrack: { ...stCfg, minWords: Math.max(1, Number(e.target.value) || 4) } })
                  }
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Alert Ghosting (hari tanpa aktivitas)</label>
                <input
                  type="number"
                  min={1}
                  value={stCfg.ghostingAlertDays}
                  onChange={(e) =>
                    updatePhase4({ stafftrack: { ...stCfg, ghostingAlertDays: Math.max(1, Number(e.target.value) || 5) } })
                  }
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Role ID Staff (pisahkan koma)</label>
                <input
                  value={stCfg.staffRoleIds.join(", ")}
                  onChange={(e) =>
                    updatePhase4({
                      stafftrack: {
                        ...stCfg,
                        staffRoleIds: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                      },
                    })
                  }
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Role ID On-Duty & Role ID Cuti (LOA)</label>
                <div className="flex gap-2">
                  <input
                    value={stCfg.dutyRoleId}
                    onChange={(e) => updatePhase4({ stafftrack: { ...stCfg, dutyRoleId: e.target.value } })}
                    placeholder="Duty Role ID"
                    className="w-1/2 rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                  />
                  <input
                    value={stCfg.loaRoleId}
                    onChange={(e) => updatePhase4({ stafftrack: { ...stCfg, loaRoleId: e.target.value } })}
                    placeholder="LOA Role ID"
                    className="w-1/2 rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Cross-Server Log Channel ID & Curhat Owner Channel ID</label>
                <div className="flex gap-2">
                  <input
                    value={stCfg.crossServerLogChannelId}
                    onChange={(e) => updatePhase4({ stafftrack: { ...stCfg, crossServerLogChannelId: e.target.value } })}
                    placeholder="Cross-Server Log ID"
                    className="w-1/2 rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                  />
                  <input
                    value={stCfg.curhatOwnerChannelId}
                    onChange={(e) => updatePhase4({ stafftrack: { ...stCfg, curhatOwnerChannelId: e.target.value } })}
                    placeholder="Curhat Owner Ch ID"
                    className="w-1/2 rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 24-Hour Heatmap */}
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Heatmap 24 Jam (WIB): Ramai Member vs Staff Online</h3>
            <div className="grid grid-cols-12 gap-1.5 sm:grid-cols-24">
              {((staffData?.heatmap ?? []) as Array<{ hourWib: number; memberMsgs: number; staffOnlineTicks: number }>).map(
                (h) => {
                  const pct = Math.max(8, Math.round((h.memberMsgs / maxHeat) * 100));
                  const gap = h.memberMsgs > 5 && h.staffOnlineTicks === 0;
                  return (
                    <div key={h.hourWib} className="flex flex-col items-center gap-1" title={`${String(h.hourWib).padStart(2, "0")}:00 WIB — ${h.memberMsgs} chat member · ${h.staffOnlineTicks} tick staff online`}>
                      <div className="flex h-16 w-full items-end rounded bg-white/5 p-0.5">
                        <div
                          className={`w-full rounded ${gap ? "bg-rose-500/80" : "bg-indigo-500/80"}`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[9px] text-zinc-500">{String(h.hourWib).padStart(2, "0")}</span>
                    </div>
                  );
                }
              )}
            </div>
            <p className="text-[11px] text-zinc-500">
              Merah = jam ramai member tanpa staff online (kandidat jadwal jaga / rekrutmen).
            </p>
          </div>

          {/* Live Staff KPI & Org Chart */}
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Struktur Staff & Ringkasan KPI 7 Hari</h3>
            <div className="space-y-2">
              {(staffData?.staff ?? []).map((s: any) => (
                <div
                  key={s.userId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{s.username}</span>
                      <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">{s.division}</span>
                      {s.isOnDuty && <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">🟢 On-Duty</span>}
                      {s.onLoa && <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">🏖️ Cuti</span>}
                      {s.isTrial && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">⏳ Trial</span>}
                      {s.isGhosting && <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">⚠️ Ghosting</span>}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-400">
                      Hadir: <strong>{s.kpi.daysPresent}/7h</strong> · Online: {s.kpi.onlineMinutes}m · DND: {s.kpi.dndMinutes}m · Idle: {s.kpi.idleMinutes}m · Chat Valid: <strong>{s.kpi.validChats}</strong> · Kudos: ⭐{s.kudosCount}
                    </div>
                  </div>
                </div>
              ))}
              {(!staffData || staffData.staff.length === 0) && (
                <div className="py-6 text-center text-xs text-zinc-500">Belum ada aktivitas staff tercatat.</div>
              )}
            </div>
          </div>

          {/* Anon Staff Feedback */}
          {(staffData?.anonFeedback?.length ?? 0) > 0 && (
            <div className="studio-card rounded-2xl p-5 space-y-2">
              <h3 className="text-sm font-semibold text-white">💌 Kotak Curhat Anonim Staff ke Owner</h3>
              {staffData.anonFeedback.map((f: any) => (
                <div key={f.id} className="rounded-xl border border-pink-500/20 bg-pink-500/5 p-3 text-xs text-zinc-200">
                  <span className="font-mono text-pink-400">#{f.id}</span> — {f.content}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================= SUB 2: OPEN RECRUITMENT (WAVE 4C) ================= */}
      {sub === "oprec" && (
        <div className="space-y-5">
          <div className="studio-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Divisi & Form Pertanyaan Oprec (Editable)</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextDiv: RecruitmentDivision = {
                      id: `div-${rcCfg.divisions.length + 1}`,
                      name: "Divisi Baru",
                      emoji: "✨",
                      description: "Deskripsi singkat divisi",
                      isOpen: true,
                      roleId: "",
                      minAccountAgeDays: 7,
                      minServerLevel: 0,
                      questions: ["Kenapa kamu ingin bergabung?", "Seberapa aktif kamu tiap minggu?"],
                    };
                    updatePhase4({ recruitment: { ...rcCfg, divisions: [...rcCfg.divisions, nextDiv] } });
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Tambah Divisi
                </button>
                <button
                  type="button"
                  onClick={() => void deployPanel("oprec/panel/send", "Panel Open Recruitment")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
                >
                  <Send className="h-3.5 w-3.5" /> Kirim Panel Oprec V2
                </button>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Channel Review Lamaran</label>
                <select
                  value={rcCfg.reviewChannelId}
                  onChange={(e) => updatePhase4({ recruitment: { ...rcCfg, reviewChannelId: e.target.value } })}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                >
                  <option value="">— Pilih Channel —</option>
                  {discordMeta.channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>#{ch.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Role ID Trial Staff & Durasi (hari)</label>
                <div className="flex gap-2">
                  <input
                    value={rcCfg.trialRoleId}
                    onChange={(e) => updatePhase4({ recruitment: { ...rcCfg, trialRoleId: e.target.value } })}
                    placeholder="Trial Role ID"
                    className="flex-1 rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={3}
                    value={rcCfg.trialDays}
                    onChange={(e) => updatePhase4({ recruitment: { ...rcCfg, trialDays: Number(e.target.value) || 14 } })}
                    className="w-20 rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Role ID Reviewer Oprec (koma)</label>
                <input
                  value={rcCfg.reviewerRoleIds.join(", ")}
                  onChange={(e) =>
                    updatePhase4({
                      recruitment: {
                        ...rcCfg,
                        reviewerRoleIds: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                      },
                    })
                  }
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="space-y-3">
              {rcCfg.divisions.map((d, idx) => (
                <div key={d.id} className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={d.emoji}
                      onChange={(e) =>
                        updatePhase4({
                          recruitment: {
                            ...rcCfg,
                            divisions: rcCfg.divisions.map((x, i) => (i === idx ? { ...x, emoji: e.target.value } : x)),
                          },
                        })
                      }
                      className="w-12 rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-center text-xs"
                    />
                    <input
                      value={d.name}
                      onChange={(e) =>
                        updatePhase4({
                          recruitment: {
                            ...rcCfg,
                            divisions: rcCfg.divisions.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x)),
                          },
                        })
                      }
                      className="flex-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-xs font-semibold text-white"
                    />
                    <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        checked={d.isOpen}
                        onChange={(e) =>
                          updatePhase4({
                            recruitment: {
                              ...rcCfg,
                              divisions: rcCfg.divisions.map((x, i) => (i === idx ? { ...x, isOpen: e.target.checked } : x)),
                            },
                          })
                        }
                      />
                      Dibuka
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updatePhase4({
                          recruitment: { ...rcCfg, divisions: rcCfg.divisions.filter((_, i) => i !== idx) },
                        })
                      }
                      className="rounded-lg p-1.5 text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={d.questions.join("\n")}
                    onChange={(e) =>
                      updatePhase4({
                        recruitment: {
                          ...rcCfg,
                          divisions: rcCfg.divisions.map((x, i) =>
                            i === idx
                              ? { ...x, questions: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 5) }
                              : x
                          ),
                        },
                      })
                    }
                    placeholder="1 pertanyaan per baris (maks 5 pertanyaan)..."
                    className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-300"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="studio-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Daftar Pelamar Oprec ({oprecApps.length})</h3>
            <div className="space-y-2">
              {oprecApps.map((a) => (
                <div key={a.id} className="rounded-xl border border-white/10 bg-black/25 p-3.5 text-xs space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-indigo-300">#{a.id}</span>{" "}
                      <strong className="text-white">{a.applicantName}</strong> →{" "}
                      <span className="text-emerald-300">{a.divisionName}</span>{" "}
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase">{a.status}</span>
                      <span className="ml-2 text-zinc-400">👍 {a.votesUp.length} · 👎 {a.votesDown.length}</span>
                    </div>
                    <select
                      value={a.status}
                      onChange={async (e) => {
                        await fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/oprec/${a.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          credentials: "include",
                          body: JSON.stringify({ status: e.target.value }),
                        });
                        onNotify(`Status pelamar #${a.id} diperbarui.`);
                        void refreshAll();
                      }}
                      className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-white"
                    >
                      <option value="pending">pending</option>
                      <option value="interview">interview</option>
                      <option value="waitlist">waitlist</option>
                      <option value="accepted">accepted</option>
                      <option value="rejected">rejected</option>
                    </select>
                  </div>
                  {(a.answers ?? []).map((qa: any, idx: number) => (
                    <div key={idx} className="text-[11px] text-zinc-400">
                      <strong>Q{idx + 1}:</strong> {qa.answer}
                    </div>
                  ))}
                </div>
              ))}
              {oprecApps.length === 0 && <div className="py-6 text-center text-xs text-zinc-500">Belum ada pelamar.</div>}
            </div>
          </div>
        </div>
      )}

      {/* ================= SUB 3: HUMAS, PARTNER & ANON (WAVE 4D) ================= */}
      {sub === "partners" && (
        <div className="space-y-5">
          <div className="studio-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Partnership CRM & Auto-Post</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void deployPanel("partners/panel/send", "Panel Partnership & Aspirasi")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Send className="h-3.5 w-3.5" /> Kirim Panel Partner V2
                </button>
                <a
                  href={`/api/guilds/${encodeURIComponent(guildId)}/ops/partners/export.csv`}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300"
                >
                  <Download className="h-3.5 w-3.5" /> Export CSV
                </a>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <select
                value={ptCfg.partnerChannelId}
                onChange={(e) => updatePhase4({ partnership: { ...ptCfg, partnerChannelId: e.target.value } })}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="">— Channel Auto-Post #partner —</option>
                {discordMeta.channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>#{ch.name}</option>
                ))}
              </select>
              <select
                value={ptCfg.reviewChannelId}
                onChange={(e) => updatePhase4({ partnership: { ...ptCfg, reviewChannelId: e.target.value } })}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                <option value="">— Channel Review Humas —</option>
                {discordMeta.channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>#{ch.name}</option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={ptCfg.antiHitAndRunAlert}
                  onChange={(e) => updatePhase4({ partnership: { ...ptCfg, antiHitAndRunAlert: e.target.checked } })}
                />
                Alert Anti Hit-and-Run (PIC keluar)
              </label>
            </div>

            {/* Quick Add Partner */}
            <div className="grid gap-2 md:grid-cols-6">
              <input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Nama Server Partner" className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white" />
              <input value={pPicId} onChange={(e) => setPPicId(e.target.value)} placeholder="PIC User ID" className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white" />
              <input value={pPicName} onChange={(e) => setPPicName(e.target.value)} placeholder="Nama PIC" className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white" />
              <input value={pInvite} onChange={(e) => setPInvite(e.target.value)} placeholder="Link Invite" className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white" />
              <input value={pTags} onChange={(e) => setPTags(e.target.value)} placeholder="Tags (koma)" className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-2 text-xs text-white" />
              <button type="button" onClick={() => void addPartner()} className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-white">
                + Tambah Partner
              </button>
            </div>

            <div className="space-y-2">
              {partners.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/25 p-3 text-xs">
                  <div>
                    <strong className="text-white">#{p.id} {p.serverName}</strong>{" "}
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase">{p.status}</span>{" "}
                    <span className={`rounded px-1.5 py-0.5 text-[10px] ${p.inviteStatus === "valid" ? "bg-emerald-500/20 text-emerald-300" : p.inviteStatus === "invalid" ? "bg-rose-500/20 text-rose-300" : "bg-white/10 text-zinc-400"}`}>
                      Invite: {p.inviteStatus}
                    </span>
                    <div className="text-[11px] text-zinc-400">
                      PIC: {p.picUsername} ({p.picUserId}) · Strike: {p.strikes} · Tags: {p.tags.join(", ") || "—"}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/partners/${p.id}/check-invite`, { method: "POST", credentials: "include" });
                        onNotify(`Link invite ${p.serverName} dicek!`);
                        void refreshAll();
                      }}
                      className="rounded-lg bg-sky-500/20 px-2 py-1 text-[11px] text-sky-300"
                    >
                      Cek Invite
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/partners/${p.id}`, {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json" },
                          credentials: "include",
                          body: JSON.stringify({ status: "active", autoPost: true }),
                        });
                        onNotify(`${p.serverName} di-approve & auto-post!`);
                        void refreshAll();
                      }}
                      className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] text-emerald-300"
                    >
                      Approve & Post
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Partner Broadcast */}
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Megaphone className="h-4 w-4 text-amber-400" /> Partner Broadcast (DM PIC Partner)
            </h3>
            <div className="grid gap-2 md:grid-cols-2">
              <input value={bcTitle} onChange={(e) => setBcTitle(e.target.value)} placeholder="Judul Pengumuman Kolaborasi" className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white" />
              <input value={bcTag} onChange={(e) => setBcTag(e.target.value)} placeholder="Filter Tag (kosongkan = semua partner aktif)" className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white" />
            </div>
            <textarea rows={2} value={bcMsg} onChange={(e) => setBcMsg(e.target.value)} placeholder="Isi pesan broadcast untuk PIC partner..." className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white" />
            <button type="button" onClick={() => void sendBroadcast()} className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-black">
              Kirim Broadcast Partner
            </button>
          </div>

          {/* 2-Way Anon Aspirations */}
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <MessageSquare className="h-4 w-4 text-violet-400" /> Kotak Aspirasi & Anon Chat 2-Arah ({aspirations.length})
            </h3>
            <div className="space-y-3">
              {aspirations.map((asp) => (
                <div key={asp.id} className="rounded-xl border border-white/10 bg-black/25 p-3.5 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-violet-300">
                      #{asp.id} {asp.senderHash} · {asp.category} ({asp.status})
                    </span>
                    {asp.status === "open" && (
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/guilds/${encodeURIComponent(guildId)}/ops/aspirations/${asp.id}/close`, { method: "POST", credentials: "include" });
                          void refreshAll();
                        }}
                        className="text-[11px] text-zinc-400 hover:text-white"
                      >
                        Tutup Sesi
                      </button>
                    )}
                  </div>
                  <div className="space-y-1">
                    {(asp.messages ?? []).map((m: any, i: number) => (
                      <div key={i} className={`rounded-lg px-2.5 py-1.5 ${m.from === "humas" ? "bg-indigo-500/15 text-indigo-200" : "bg-white/5 text-zinc-200"}`}>
                        <strong>{m.authorLabel}:</strong> {m.text}
                      </div>
                    ))}
                  </div>
                  {asp.status === "open" && (
                    <div className="flex gap-2">
                      <input
                        value={anonReplies[asp.id] || ""}
                        onChange={(e) => setAnonReplies((prev) => ({ ...prev, [asp.id]: e.target.value }))}
                        placeholder="Balas ke DM member (identitas pengirim tetap rahasia)..."
                        className="flex-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void replyAspiration(asp.id)}
                        className="rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Balas
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {aspirations.length === 0 && <div className="py-4 text-center text-xs text-zinc-500">Belum ada aspirasi anonim.</div>}
            </div>
          </div>
        </div>
      )}

      {/* ================= SUB 4: INVITE TRACKER & CAMPAIGNS (WAVE 4E) ================= */}
      {sub === "invites" && (
        <div className="space-y-5">
          <div className="studio-card rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Pengaturan Invite Tracker, Anti-Fake & Campaign</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Channel Log Invite</label>
                <select
                  value={invCfg.logChannelId}
                  onChange={(e) => updatePhase4({ invites: { ...invCfg, logChannelId: e.target.value } })}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                >
                  <option value="">— Nonaktif —</option>
                  {discordMeta.channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>#{ch.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Batas Umur Akun Fake (hari)</label>
                <input
                  type="number"
                  min={0}
                  value={invCfg.fakeAccountAgeDays}
                  onChange={(e) => updatePhase4({ invites: { ...invCfg, fakeAccountAgeDays: Number(e.target.value) || 0 } })}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            {/* Add Campaign */}
            <div className="flex flex-wrap gap-2">
              <input value={campCode} onChange={(e) => setCampCode(e.target.value)} placeholder="Kode Invite (misal: merra-tt)" className="rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white" />
              <input value={campLabel} onChange={(e) => setCampLabel(e.target.value)} placeholder="Label Campaign" className="rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white" />
              <input value={campSource} onChange={(e) => setCampSource(e.target.value)} placeholder="Sumber (TikTok/IG/Partner)" className="rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white" />
              <button
                type="button"
                onClick={() => {
                  if (!campCode.trim() || !campLabel.trim()) return;
                  updatePhase4({
                    invites: {
                      ...invCfg,
                      campaigns: [...invCfg.campaigns, { code: campCode.trim(), label: campLabel.trim(), source: campSource.trim() || "Social" }],
                    },
                  });
                  setCampCode("");
                  setCampLabel("");
                }}
                className="rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white"
              >
                + Tambah Campaign
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="studio-card rounded-2xl p-5 space-y-2">
              <h3 className="text-sm font-semibold text-white">🏆 Invite Leaderboard</h3>
              {inviteData.leaderboard.map((u, idx) => (
                <div key={u.userId} className="flex items-center justify-between rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs">
                  <span className="font-semibold text-white">#{idx + 1} {u.userId}</span>
                  <span className="text-zinc-300">
                    <strong className="text-emerald-300">{u.total}</strong> (Reg {u.regular} · Left {u.left} · Fake {u.fake} · Bonus {u.bonus})
                  </span>
                </div>
              ))}
              {inviteData.leaderboard.length === 0 && <div className="py-4 text-center text-xs text-zinc-500">Belum ada data invite.</div>}
            </div>
            <div className="studio-card rounded-2xl p-5 space-y-2">
              <h3 className="text-sm font-semibold text-white">📣 Performa Kode & Campaign</h3>
              {inviteData.campaigns.map((c) => (
                <div key={c.code} className="flex items-center justify-between rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs">
                  <span className="font-mono text-indigo-300">{c.code}</span>
                  <span className="text-zinc-300">
                    <CheckCircle2 className="mr-1 inline h-3 w-3 text-emerald-400" />
                    {c.active} aktif / {c.joins} join
                  </span>
                </div>
              ))}
              {inviteData.campaigns.length === 0 && <div className="py-4 text-center text-xs text-zinc-500">Belum ada join via invite code.</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
