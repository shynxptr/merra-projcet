import { useEffect, useState } from "react";
import {
  ShieldAlert,
  Plus,
  Trash2,
  RotateCcw,
  Send,
  Download,
  CheckCircle2,
  XCircle,
  Scale,
  BookOpen,
  Settings2,
  UserCheck,
} from "lucide-react";
import type {
  GuildConfig,
  ModActionType,
  ModBab,
  ModPointTier,
  ModRuleAyat,
  StaffInternalRule,
} from "@merra/shared";
import type { DiscordMeta } from "../lib/api.js";
import { SubTabs } from "../components/SubTabs.js";

interface ModCaseItem {
  id: number;
  targetUserId: string;
  targetUsername: string;
  moderatorName: string;
  approverName: string | null;
  ruleCode: string;
  pasalLabel: string;
  pointsAdded: number;
  totalPointsAfter: number;
  actionLabel: string;
  reason: string;
  status: string;
  createdAt: string;
}

interface StaffEvalItem {
  id: number;
  targetStaffId: string;
  targetStaffName: string;
  evaluatorName: string;
  ruleCode: string;
  ruleTitle: string;
  sanction: string;
  notes: string;
  status: "recorded" | "resolved" | "revoked";
  createdAt: string;
}

interface ModSummary {
  stats: {
    totalCases: number;
    executedCases: number;
    pendingApprovals: number;
    appealedCases: number;
    staffEvals: number;
  };
  cases: ModCaseItem[];
  staffEvals: StaffEvalItem[];
}

interface Props {
  guildId: string;
  config: GuildConfig;
  discordMeta: DiscordMeta;
  onChange: (next: GuildConfig) => void;
  onConfigReload: (next: GuildConfig) => void;
  onNotify: (msg: string) => void;
}

type SubKey = "rules" | "settings" | "cases" | "staff";

const ACTION_OPTIONS: Array<{ value: ModActionType; label: string }> = [
  { value: "warning", label: "Warning" },
  { value: "timeout_1h", label: "Timeout 1 Jam" },
  { value: "timeout_24h", label: "Timeout 24 Jam" },
  { value: "kick", label: "Kick" },
  { value: "temp_ban_7d", label: "Temp Ban 7 Hari" },
  { value: "temp_ban_14d", label: "Temp Ban 14 Hari" },
  { value: "perm_ban", label: "Permanent Ban" },
];

export function ModerationTab({
  guildId,
  config,
  discordMeta,
  onChange,
  onConfigReload,
  onNotify,
}: Props) {
  const [sub, setSub] = useState<SubKey>("rules");
  const [babFilter, setBabFilter] = useState<string>("ALL");
  const [searchRule, setSearchRule] = useState("");
  const [summary, setSummary] = useState<ModSummary | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [panelChannelId, setPanelChannelId] = useState("");

  // Quick Issue Case form
  const [caseTargetId, setCaseTargetId] = useState("");
  const [caseTargetName, setCaseTargetName] = useState("");
  const [caseRuleCode, setCaseRuleCode] = useState("");
  const [caseReason, setCaseReason] = useState("");
  const [casePoints, setCasePoints] = useState("");
  const [caseEvidence, setCaseEvidence] = useState("");

  // Quick Staff Eval form
  const [evalStaffId, setEvalStaffId] = useState("");
  const [evalStaffName, setEvalStaffName] = useState("");
  const [evalRuleCode, setEvalRuleCode] = useState("");
  const [evalSanction, setEvalSanction] = useState("");
  const [evalNotes, setEvalNotes] = useState("");

  const modCfg = config.phase4.moderation;

  const updateMod = (patch: Partial<typeof modCfg>) => {
    onChange({
      ...config,
      phase4: {
        ...config.phase4,
        moderation: {
          ...modCfg,
          ...patch,
        },
      },
    });
  };

  async function loadSummary(filter = statusFilter) {
    try {
      const res = await fetch(
        `/api/guilds/${encodeURIComponent(guildId)}/moderation/summary?status=${encodeURIComponent(filter)}`,
        { credentials: "include" }
      );
      if (res.ok) {
        const data = (await res.json()) as ModSummary;
        setSummary(data);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    void loadSummary(statusFilter);
  }, [guildId, statusFilter]);

  useEffect(() => {
    if (!caseRuleCode && modCfg.rules[0]) setCaseRuleCode(modCfg.rules[0].code);
    if (!evalRuleCode && modCfg.staffRules[0]) setEvalRuleCode(modCfg.staffRules[0].code);
    if (!panelChannelId && discordMeta.channels[0]) setPanelChannelId(discordMeta.channels[0].id);
  }, [modCfg.rules, modCfg.staffRules, discordMeta.channels]);

  const filteredRules = modCfg.rules.filter((r) => {
    if (babFilter !== "ALL" && r.bab !== babFilter) return false;
    if (!searchRule.trim()) return true;
    const q = searchRule.toLowerCase();
    return (
      r.code.toLowerCase().includes(q) ||
      r.babLabel.toLowerCase().includes(q) ||
      r.pasalTitle.toLowerCase().includes(q) ||
      r.shortLabel.toLowerCase().includes(q) ||
      r.summary.toLowerCase().includes(q)
    );
  });

  const updateRule = (code: string, patch: Partial<ModRuleAyat>) => {
    updateMod({
      rules: modCfg.rules.map((r) => (r.code === code ? { ...r, ...patch } : r)),
    });
  };

  const addRule = () => {
    const defaultBab = babFilter !== "ALL" ? babFilter : modCfg.babs[0]?.id || "I";
    const nextNum = modCfg.rules.length + 1;
    const newRule: ModRuleAyat = {
      code: `B${defaultBab}-P${nextNum}-A1`,
      bab: defaultBab,
      babLabel: `Bab ${defaultBab} Pasal ${nextNum} Ayat 1`,
      pasal: nextNum,
      ayat: 1,
      pasalTitle: "Judul Pasal Baru",
      shortLabel: `Pasal ${nextNum} Ayat 1 (1 Poin • Warning) — Ringkasan Singkat`,
      summary: "Tuliskan isi lengkap aturan pasal ini sesuai kebijakan {server_name}.",
      pointsOptions: [1],
    };
    updateMod({ rules: [newRule, ...modCfg.rules] });
    onNotify(`Menambahkan pasal baru ${newRule.code}. Klik Save Changes untuk menyimpan.`);
  };

  const deleteRule = (code: string) => {
    updateMod({ rules: modCfg.rules.filter((r) => r.code !== code) });
  };

  const addBab = () => {
    const id = `B${modCfg.babs.length + 1}`;
    const next: ModBab = { id, label: `Bab ${id} — Kategori Baru`, description: "Deskripsi bab" };
    updateMod({ babs: [...modCfg.babs, next] });
  };

  const updateBab = (idx: number, patch: Partial<ModBab>) => {
    updateMod({ babs: modCfg.babs.map((b, i) => (i === idx ? { ...b, ...patch } : b)) });
  };

  const deleteBab = (idx: number) => {
    updateMod({ babs: modCfg.babs.filter((_, i) => i !== idx) });
  };

  const updateTier = (idx: number, patch: Partial<ModPointTier>) => {
    updateMod({
      pointTiers: modCfg.pointTiers.map((t, i) => (i === idx ? { ...t, ...patch } : t)),
    });
  };

  const addTier = () => {
    const nextPts = (modCfg.pointTiers[modCfg.pointTiers.length - 1]?.minPoints ?? 0) + 1;
    updateMod({
      pointTiers: [
        ...modCfg.pointTiers,
        {
          minPoints: nextPts,
          actionType: "warning",
          actionLabel: "Warning",
          categoryLabel: "Custom",
          resetDays: 30,
          requireTwoKey: false,
        },
      ],
    });
  };

  const deleteTier = (idx: number) => {
    updateMod({ pointTiers: modCfg.pointTiers.filter((_, i) => i !== idx) });
  };

  const updateStaffRule = (idx: number, patch: Partial<StaffInternalRule>) => {
    updateMod({
      staffRules: modCfg.staffRules.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    });
  };

  const addStaffRule = () => {
    const idx = modCfg.staffRules.length + 14;
    updateMod({
      staffRules: [
        ...modCfg.staffRules,
        {
          code: `B5-P${idx}`,
          title: `Bab V Pasal ${idx} — Aturan Internal Staff Baru`,
          summary: "Deskripsi pelanggaran internal staff.",
          defaultSanction: "SP1 hingga Pencabutan Jabatan",
        },
      ],
    });
  };

  async function handleResetPreset() {
    if (!confirm("Reset semua Bab, Pasal/Ayat, Tier Poin & Template ke Preset Bawaan (Pasal 1–16)?")) return;
    const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/moderation/reset-preset`, {
      method: "POST",
      credentials: "include",
    });
    if (res.ok) {
      const data = (await res.json()) as { config: GuildConfig };
      onConfigReload(data.config);
      onNotify("Buku Pasal berhasil di-reset ke Preset Bawaan!");
    }
  }

  async function handleSendPanel() {
    if (!panelChannelId) return onNotify("Pilih channel Discord dulu.");
    const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/moderation/panel/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ channelId: panelChannelId }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok) onNotify("Panel Moderasi 4-Tombol berhasil dikirim ke Discord!");
    else onNotify(data.error || "Gagal mengirim panel.");
  }

  async function handleCreateCase() {
    if (!caseTargetId.trim() || !caseRuleCode || !caseReason.trim()) {
      return onNotify("Isi Target User ID, Pasal, dan Alasan.");
    }
    const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/moderation/cases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        targetUserId: caseTargetId.trim(),
        targetUsername: caseTargetName.trim() || caseTargetId.trim(),
        ruleCode: caseRuleCode,
        pointsAdded: casePoints ? Number(casePoints) : undefined,
        reason: caseReason.trim(),
        evidenceUrl: caseEvidence.trim() || undefined,
      }),
    });
    const data = (await res.json()) as { pendingApproval?: boolean; record?: ModCaseItem; error?: string };
    if (res.ok) {
      setCaseTargetId("");
      setCaseTargetName("");
      setCaseReason("");
      setCasePoints("");
      setCaseEvidence("");
      onNotify(
        data.pendingApproval
          ? `Case #${data.record?.id} masuk antrean Two-Key Approval.`
          : `Case #${data.record?.id} tereksekusi (${data.record?.actionLabel})!`
      );
      void loadSummary();
    } else {
      onNotify(data.error || "Gagal membuat case.");
    }
  }

  async function handleCaseAction(caseId: number, action: "approve" | "reject" | "appeal") {
    const res = await fetch(
      `/api/guilds/${encodeURIComponent(guildId)}/moderation/cases/${caseId}/${action}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(action === "appeal" ? { note: "Disetujui melalui Admin Studio" } : {}),
      }
    );
    if (res.ok) {
      onNotify(
        action === "approve"
          ? `Case #${caseId} disetujui & dieksekusi!`
          : action === "reject"
            ? `Case #${caseId} ditolak.`
            : `Banding Case #${caseId} disetujui & poin dicabut!`
      );
      void loadSummary();
    }
  }

  async function handleCreateStaffEval() {
    if (!evalStaffId.trim() || !evalRuleCode || !evalSanction.trim() || !evalNotes.trim()) {
      return onNotify("Lengkapi Staff ID, Pasal Bab V, Sanksi, dan Catatan.");
    }
    const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/moderation/staff-evals`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        targetStaffId: evalStaffId.trim(),
        targetStaffName: evalStaffName.trim() || evalStaffId.trim(),
        ruleCode: evalRuleCode,
        sanction: evalSanction.trim(),
        notes: evalNotes.trim(),
      }),
    });
    if (res.ok) {
      setEvalStaffId("");
      setEvalStaffName("");
      setEvalSanction("");
      setEvalNotes("");
      onNotify("Evaluasi Staff Bab V tercatat!");
      void loadSummary();
    }
  }

  async function handleStaffEvalStatus(id: number, status: "recorded" | "resolved" | "revoked") {
    const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/moderation/staff-evals/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      onNotify(`Status Evaluasi #${id} diubah ke ${status}.`);
      void loadSummary();
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="studio-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400">
            <Scale className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Moderation, Buku Pasal & Two-Key Desk</h2>
            <p className="text-xs text-zinc-400">
              100% Zero-Hardcode: ubah Bab, Pasal/Ayat, Tier Poin, dan Template DM khusus untuk{" "}
              <span className="font-semibold text-zinc-200">{config.brand.serverName}</span>.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetPreset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Preset Pasal 1–16
          </button>
          <a
            href={`/api/guilds/${encodeURIComponent(guildId)}/moderation/cases/export.csv`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </div>
      </div>

      <SubTabs
        active={sub}
        onChange={(k) => setSub(k as SubKey)}
        items={[
          {
            key: "rules",
            label: "Buku Pasal",
            badge: modCfg.rules.length,
            icon: <BookOpen className="h-3.5 w-3.5" />,
          },
          {
            key: "settings",
            label: "Tier Poin, Role & Template",
            icon: <Settings2 className="h-3.5 w-3.5" />,
          },
          {
            key: "cases",
            label: "Kasus & Banding",
            badge: summary?.stats.totalCases ?? 0,
            icon: <ShieldAlert className="h-3.5 w-3.5" />,
          },
          {
            key: "staff",
            label: "Evaluasi Staff Bab V",
            badge: modCfg.staffRules.length,
            icon: <UserCheck className="h-3.5 w-3.5" />,
          },
        ]}
      />

      {/* SUB 1: BUKU PASAL & AYAT EDITOR */}
      {sub === "rules" && (
        <div className="space-y-5">
          {/* Bab Editor */}
          <div className="studio-card rounded-2xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Daftar Bab Peraturan ({modCfg.babs.length})</h3>
              <button
                type="button"
                onClick={addBab}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/20 px-2.5 py-1.5 text-xs font-semibold text-indigo-300 hover:bg-indigo-500/30"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Bab
              </button>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {modCfg.babs.map((b, idx) => (
                <div key={`${b.id}-${idx}`} className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={b.id}
                      onChange={(e) => updateBab(idx, { id: e.target.value })}
                      className="w-16 rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs font-bold text-indigo-300"
                      placeholder="ID"
                    />
                    <input
                      value={b.label}
                      onChange={(e) => updateBab(idx, { label: e.target.value })}
                      className="flex-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-xs text-white"
                      placeholder="Nama Bab"
                    />
                    <button
                      type="button"
                      onClick={() => deleteBab(idx)}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <input
                    value={b.description}
                    onChange={(e) => updateBab(idx, { description: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1 text-xs text-zinc-300"
                    placeholder="Ringkasan cakupan Bab"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Pasal & Ayat Editor */}
          <div className="studio-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBabFilter("ALL")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    babFilter === "ALL" ? "bg-indigo-500 text-white" : "bg-white/5 text-zinc-400 hover:text-white"
                  }`}
                >
                  Semua ({modCfg.rules.length})
                </button>
                {modCfg.babs.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBabFilter(b.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                      babFilter === b.id ? "bg-indigo-500 text-white" : "bg-white/5 text-zinc-400 hover:text-white"
                    }`}
                  >
                    Bab {b.id} ({modCfg.rules.filter((r) => r.bab === b.id).length})
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  value={searchRule}
                  onChange={(e) => setSearchRule(e.target.value)}
                  placeholder="Cari pasal / kata kunci..."
                  className="rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  onClick={addRule}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
                >
                  <Plus className="h-3.5 w-3.5" /> Tambah Pasal
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {filteredRules.map((rule) => (
                <div
                  key={rule.code}
                  className="rounded-xl border border-white/10 bg-black/25 p-4 space-y-2.5"
                >
                  <div className="grid gap-2 md:grid-cols-6">
                    <input
                      value={rule.code}
                      onChange={(e) => updateRule(rule.code, { code: e.target.value })}
                      className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono text-xs text-indigo-300"
                      placeholder="Kode (B1-P1-A1)"
                    />
                    <select
                      value={rule.bab}
                      onChange={(e) => updateRule(rule.code, { bab: e.target.value })}
                      className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white"
                    >
                      {modCfg.babs.map((b) => (
                        <option key={b.id} value={b.id}>
                          Bab {b.id}
                        </option>
                      ))}
                    </select>
                    <input
                      value={rule.babLabel}
                      onChange={(e) => updateRule(rule.code, { babLabel: e.target.value })}
                      className="md:col-span-2 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white"
                      placeholder="Bab I Pasal 1 Ayat 1"
                    />
                    <input
                      value={rule.pasalTitle}
                      onChange={(e) => updateRule(rule.code, { pasalTitle: e.target.value })}
                      className="md:col-span-2 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold text-white"
                      placeholder="Judul Pasal"
                    />
                  </div>
                  <div className="grid gap-2 md:grid-cols-6">
                    <input
                      value={rule.shortLabel}
                      onChange={(e) => updateRule(rule.code, { shortLabel: e.target.value })}
                      className="md:col-span-3 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-200"
                      placeholder="Label pendek di Dropdown Discord (maks 100 char)"
                    />
                    <input
                      value={rule.pointsOptions.join(", ")}
                      onChange={(e) => {
                        const nums = e.target.value
                          .split(",")
                          .map((s) => Number(s.trim()))
                          .filter((n) => Number.isFinite(n) && n >= 1);
                        updateRule(rule.code, { pointsOptions: nums.length ? nums : [1] });
                      }}
                      className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-amber-300"
                      placeholder="Poin (misal: 2, 3)"
                    />
                    <input
                      value={rule.extraNote || ""}
                      onChange={(e) => updateRule(rule.code, { extraNote: e.target.value || undefined })}
                      className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-300"
                      placeholder="Catatan ekstra (opsional)"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => deleteRule(rule.code)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-400 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Hapus
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={rule.summary}
                    onChange={(e) => updateRule(rule.code, { summary: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-300"
                    placeholder="Isi / penjelasan lengkap ayat..."
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUB 2: TIER POIN, ROLE & TEMPLATE */}
      {sub === "settings" && (
        <div className="space-y-5">
          {/* Routing & Toggles */}
          <div className="studio-card rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Channel, Role & Pengaturan Keamanan</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Channel Log Moderasi (#mod-log)</label>
                <select
                  value={modCfg.modLogChannelId}
                  onChange={(e) => updateMod({ modLogChannelId: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                >
                  <option value="">— Belum dipilih —</option>
                  {discordMeta.channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      #{ch.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Channel Two-Key Approval</label>
                <select
                  value={modCfg.approvalChannelId}
                  onChange={(e) => updateMod({ approvalChannelId: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                >
                  <option value="">— Ikut #mod-log —</option>
                  {discordMeta.channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      #{ch.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  Role ID Moderator (pisahkan koma)
                </label>
                <input
                  value={modCfg.modRoleIds.join(", ")}
                  onChange={(e) =>
                    updateMod({
                      modRoleIds: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="123456789012345678, ..."
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  Role ID Approver Key #2 (Koordinator/Admin)
                </label>
                <input
                  value={modCfg.approverRoleIds.join(", ")}
                  onChange={(e) =>
                    updateMod({
                      approverRoleIds: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="123456789012345678, ..."
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  Role ID Terlindungi (Staff/Donatur — wajib Two-Key)
                </label>
                <input
                  value={modCfg.protectedRoleIds.join(", ")}
                  onChange={(e) =>
                    updateMod({
                      protectedRoleIds: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="123456789012345678, ..."
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Maksimal Poin (Zero Tolerance)</label>
                <input
                  type="number"
                  min={3}
                  max={50}
                  value={modCfg.maxPoints}
                  onChange={(e) => updateMod({ maxPoints: Math.max(3, Number(e.target.value) || 6) })}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-2 text-xs text-zinc-300">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={modCfg.enableTwoKeyApproval}
                  onChange={(e) => updateMod({ enableTwoKeyApproval: e.target.checked })}
                />
                Aktifkan Two-Key Approval (Perm Ban & Role Terlindungi)
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={modCfg.sendMemberDm}
                  onChange={(e) => updateMod({ sendMemberDm: e.target.checked })}
                />
                Kirim DM Pemberitahuan Resmi ke Member
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={modCfg.showPublicRulebook}
                  onChange={(e) => updateMod({ showPublicRulebook: e.target.checked })}
                />
                Tampilkan Buku Pasal di Halaman Publik (/s/slug)
              </label>
            </div>

            {/* Deploy Panel */}
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-500/20 bg-indigo-500/10 p-3">
              <span className="text-xs font-semibold text-indigo-200">Pasang Panel 4-Tombol ke Discord:</span>
              <select
                value={panelChannelId}
                onChange={(e) => setPanelChannelId(e.target.value)}
                className="rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">— Pilih Channel —</option>
                {discordMeta.channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    #{ch.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleSendPanel}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400"
              >
                <Send className="h-3.5 w-3.5" /> Kirim Panel
              </button>
            </div>
          </div>

          {/* Point Tiers */}
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Skala Eskalasi Poin (Editable)</h3>
              <button
                type="button"
                onClick={addTier}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/20 px-2.5 py-1.5 text-xs font-semibold text-indigo-300"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Tier
              </button>
            </div>
            <div className="space-y-2">
              {modCfg.pointTiers.map((t, idx) => (
                <div
                  key={idx}
                  className="grid items-center gap-2 rounded-xl border border-white/10 bg-black/25 p-3 md:grid-cols-7"
                >
                  <input
                    type="number"
                    min={1}
                    value={t.minPoints}
                    onChange={(e) => updateTier(idx, { minPoints: Number(e.target.value) || 1 })}
                    className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-xs font-bold text-amber-300"
                    title="Minimal Poin"
                  />
                  <select
                    value={t.actionType}
                    onChange={(e) => updateTier(idx, { actionType: e.target.value as ModActionType })}
                    className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-white"
                  >
                    {ACTION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    value={t.actionLabel}
                    onChange={(e) => updateTier(idx, { actionLabel: e.target.value })}
                    className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-white"
                    placeholder="Label Sanksi"
                  />
                  <input
                    value={t.categoryLabel}
                    onChange={(e) => updateTier(idx, { categoryLabel: e.target.value })}
                    className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-zinc-300"
                    placeholder="Kategori"
                  />
                  <input
                    type="number"
                    value={t.resetDays ?? ""}
                    onChange={(e) =>
                      updateTier(idx, { resetDays: e.target.value ? Number(e.target.value) : null })
                    }
                    className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-zinc-300"
                    placeholder="Reset (hari / kosong=perm)"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={t.requireTwoKey}
                      onChange={(e) => updateTier(idx, { requireTwoKey: e.target.checked })}
                    />
                    Two-Key
                  </label>
                  <button
                    type="button"
                    onClick={() => deleteTier(idx)}
                    className="justify-self-end rounded-lg p-1.5 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Templates */}
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Template Pesan & DM Formal (Variabel: {"{server_name}"}, {"{user}"}, {"{pasal}"}, {"{points}"}, {"{total_points}"}, {"{action}"}, {"{reason}"}, {"{reset}"})
            </h3>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Judul Panel Moderasi</label>
                <input
                  value={modCfg.panelTitle}
                  onChange={(e) => updateMod({ panelTitle: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Footer Panel Moderasi</label>
                <input
                  value={modCfg.panelFooter}
                  onChange={(e) => updateMod({ panelFooter: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Template Peringatan Publik di Chat</label>
              <textarea
                rows={2}
                value={modCfg.templates.publicWarning}
                onChange={(e) =>
                  updateMod({ templates: { ...modCfg.templates, publicWarning: e.target.value } })
                }
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-200"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Template DM Pemberitahuan Sanksi</label>
              <textarea
                rows={6}
                value={modCfg.templates.memberDmNotice}
                onChange={(e) =>
                  updateMod({ templates: { ...modCfg.templates, memberDmNotice: e.target.value } })
                }
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 font-mono text-xs text-zinc-200"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-zinc-400">Template DM Persetujuan Banding</label>
              <textarea
                rows={2}
                value={modCfg.templates.appealApprovedDm}
                onChange={(e) =>
                  updateMod({ templates: { ...modCfg.templates, appealApprovedDm: e.target.value } })
                }
                className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-200"
              />
            </div>
          </div>
        </div>
      )}

      {/* SUB 3: KASUS & BANDING */}
      {sub === "cases" && (
        <div className="space-y-5">
          {/* Stats */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              { label: "Total Cases", val: summary?.stats.totalCases ?? 0, cls: "text-white" },
              { label: "Tereksekusi", val: summary?.stats.executedCases ?? 0, cls: "text-indigo-400" },
              { label: "Pending Two-Key", val: summary?.stats.pendingApprovals ?? 0, cls: "text-amber-400" },
              { label: "Banding Disetujui", val: summary?.stats.appealedCases ?? 0, cls: "text-emerald-400" },
              { label: "Evaluasi Staff", val: summary?.stats.staffEvals ?? 0, cls: "text-rose-400" },
            ].map((s) => (
              <div key={s.label} className="studio-card rounded-xl p-3.5">
                <div className="text-[11px] text-zinc-400">{s.label}</div>
                <div className={`mt-1 text-xl font-bold ${s.cls}`}>{s.val}</div>
              </div>
            ))}
          </div>

          {/* Issue Case Form */}
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Tindak Member Langsung dari Web</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <input
                value={caseTargetId}
                onChange={(e) => setCaseTargetId(e.target.value)}
                placeholder="Discord User ID Target"
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
              <input
                value={caseTargetName}
                onChange={(e) => setCaseTargetName(e.target.value)}
                placeholder="Username Target (opsional)"
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
              <select
                value={caseRuleCode}
                onChange={(e) => setCaseRuleCode(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                {modCfg.rules.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.code} — {r.shortLabel}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 md:grid-cols-4">
              <input
                value={caseReason}
                onChange={(e) => setCaseReason(e.target.value)}
                placeholder="Alasan / kronologi pelanggaran..."
                className="md:col-span-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
              <input
                value={casePoints}
                onChange={(e) => setCasePoints(e.target.value)}
                placeholder="Override Poin (opsional)"
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
              <input
                value={caseEvidence}
                onChange={(e) => setCaseEvidence(e.target.value)}
                placeholder="URL Bukti (opsional)"
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={handleCreateCase}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400"
            >
              <ShieldAlert className="h-3.5 w-3.5" /> Terapkan Sanksi
            </button>
          </div>

          {/* Case List */}
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Riwayat Mod Cases</h3>
              <div className="flex gap-1.5">
                {["all", "pending_approval", "executed", "appealed", "rejected"].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                      statusFilter === st ? "bg-indigo-500 text-white" : "bg-white/5 text-zinc-400"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              {(summary?.cases ?? []).map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 p-3.5"
                >
                  <div className="space-y-0.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-indigo-300">#{c.id}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-200">
                        {c.status}
                      </span>
                      <span className="font-semibold text-white">{c.targetUsername}</span>
                      <span className="text-zinc-500">({c.targetUserId})</span>
                      <span className="font-semibold text-amber-300">
                        +{c.pointsAdded}p → {c.totalPointsAfter}/{modCfg.maxPoints}
                      </span>
                      <span className="font-semibold text-rose-300">{c.actionLabel}</span>
                    </div>
                    <div className="text-zinc-300">
                      <span className="font-mono text-indigo-300">{c.ruleCode}</span> — {c.reason}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Mod: {c.moderatorName} {c.approverName ? `• Approver: ${c.approverName}` : ""} •{" "}
                      {new Date(c.createdAt).toLocaleString("id-ID")}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {c.status === "pending_approval" && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCaseAction(c.id, "approve")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCaseAction(c.id, "reject")}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/30"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Tolak
                        </button>
                      </>
                    )}
                    {c.status === "executed" && (
                      <button
                        type="button"
                        onClick={() => handleCaseAction(c.id, "appeal")}
                        className="rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/30"
                      >
                        🕊️ Setujui Banding
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {summary && summary.cases.length === 0 && (
                <div className="py-8 text-center text-xs text-zinc-500">Belum ada case di filter ini.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB 4: EVALUASI STAFF BAB V */}
      {sub === "staff" && (
        <div className="space-y-5">
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Pasal Internal Staff (Bab V — Editable)</h3>
              <button
                type="button"
                onClick={addStaffRule}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/20 px-2.5 py-1.5 text-xs font-semibold text-indigo-300"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Pasal Staff
              </button>
            </div>
            {modCfg.staffRules.map((sr, idx) => (
              <div key={idx} className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-2">
                <div className="flex gap-2">
                  <input
                    value={sr.code}
                    onChange={(e) => updateStaffRule(idx, { code: e.target.value })}
                    className="w-24 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 font-mono text-xs text-indigo-300"
                  />
                  <input
                    value={sr.title}
                    onChange={(e) => updateStaffRule(idx, { title: e.target.value })}
                    className="flex-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs font-semibold text-white"
                  />
                  <button
                    type="button"
                    onClick={() => updateMod({ staffRules: modCfg.staffRules.filter((_, i) => i !== idx) })}
                    className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={sr.summary}
                  onChange={(e) => updateStaffRule(idx, { summary: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-zinc-300"
                />
                <input
                  value={sr.defaultSanction}
                  onChange={(e) => updateStaffRule(idx, { defaultSanction: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-amber-300"
                  placeholder="Sanksi bawaan"
                />
              </div>
            ))}
          </div>

          <div className="studio-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Catat Evaluasi Internal Staff</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <input
                value={evalStaffId}
                onChange={(e) => setEvalStaffId(e.target.value)}
                placeholder="Discord User ID Staff"
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
              <input
                value={evalStaffName}
                onChange={(e) => setEvalStaffName(e.target.value)}
                placeholder="Nama Staff"
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
              <select
                value={evalRuleCode}
                onChange={(e) => setEvalRuleCode(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              >
                {modCfg.staffRules.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} — {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <input
                value={evalSanction}
                onChange={(e) => setEvalSanction(e.target.value)}
                placeholder="Sanksi (misal: SP1 / Demotion)"
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
              <input
                value={evalNotes}
                onChange={(e) => setEvalNotes(e.target.value)}
                placeholder="Kronologi & catatan evaluasi..."
                className="rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="button"
              onClick={handleCreateStaffEval}
              className="rounded-xl bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400"
            >
              Simpan Evaluasi Staff
            </button>

            <div className="space-y-2 pt-2">
              {(summary?.staffEvals ?? []).map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/25 p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-white">
                      #{ev.id} {ev.targetStaffName} • <span className="text-indigo-300">{ev.ruleCode}</span> —{" "}
                      <span className="text-amber-300">{ev.sanction}</span>
                    </div>
                    <div className="text-zinc-400">{ev.notes}</div>
                  </div>
                  <select
                    value={ev.status}
                    onChange={(e) =>
                      handleStaffEvalStatus(ev.id, e.target.value as "recorded" | "resolved" | "revoked")
                    }
                    className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-white"
                  >
                    <option value="recorded">recorded</option>
                    <option value="resolved">resolved</option>
                    <option value="revoked">revoked</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
