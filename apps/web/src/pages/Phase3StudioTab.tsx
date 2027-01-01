import { useState } from "react";
import type { GuildConfig, TempVoiceHub } from "@merra/shared";
import { Headphones, Plus, Radio, Send, Trash2, Trophy } from "lucide-react";
import type { DiscordMeta } from "../lib/api.js";
import { SubTabs } from "../components/SubTabs.js";

interface Props {
  guildId: string;
  config: GuildConfig;
  discordMeta: DiscordMeta;
  onChange: (next: GuildConfig) => void;
  onNotify: (msg: string) => void;
}

export function Phase3StudioTab({ guildId, config, discordMeta, onChange, onNotify }: Props) {
  const [sub, setSub] = useState<"tempvoice" | "leveling" | "music">("tempvoice");
  const [panelChannelId, setPanelChannelId] = useState("");
  const [sendingPanel, setSendingPanel] = useState(false);

  const p3 = config.phase3;
  const tv = p3.tempvoice;
  const lv = p3.leveling;
  const mu = p3.music;

  const updateP3 = (patch: Partial<GuildConfig["phase3"]>) =>
    onChange({ ...config, phase3: { ...p3, ...patch } });

  const updateTv = (patch: Partial<typeof tv>) => updateP3({ tempvoice: { ...tv, ...patch } });
  const updateLv = (patch: Partial<typeof lv>) => updateP3({ leveling: { ...lv, ...patch } });
  const updateMu = (patch: Partial<typeof mu>) => updateP3({ music: { ...mu, ...patch } });

  const textChannels = discordMeta.channels.filter((c) => c.type === 0 || c.type === 5);
  const voiceChannels = discordMeta.channels.filter((c) => c.type === 2 || c.type === 13);
  const categories = discordMeta.channels.filter((c) => c.type === 4);

  const addHub = () => {
    const hub: TempVoiceHub = {
      id: `hub-${Date.now().toString(36)}`,
      joinChannelId: voiceChannels[0]?.id || "",
      categoryId: categories[0]?.id || "",
      interfaceChannelId: textChannels[0]?.id || "",
      nameTemplate: "🔊 {username}'s Room",
      defaultUserLimit: 0,
      defaultBitrate: 64000,
    };
    updateTv({ hubs: [...tv.hubs, hub] });
  };

  const sendTempVoicePanel = async () => {
    const chId = panelChannelId || tv.hubs[0]?.interfaceChannelId || textChannels[0]?.id || "";
    if (!chId) {
      onNotify("Pilih channel teks tujuan dulu.");
      return;
    }
    setSendingPanel(true);
    try {
      const res = await fetch(`/api/guilds/${encodeURIComponent(guildId)}/tempvoice/send-panel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channelId: chId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengirim panel");
      onNotify(data.demoMode ? "Mode demo: panel siap dikirim saat bot online." : "Panel TempVoice 15-tombol terkirim!");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Gagal mengirim panel TempVoice.");
    } finally {
      setSendingPanel(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Voice, Leveling & 24/7 Music (Fase 3)</h2>
          <p className="text-xs text-zinc-400">
            Atur TempVoice 15-Tombol, 3-Track Leveling + Role Shop, dan Music & 24/7 Radio (100% Gratis) tanpa hardcode.
          </p>
        </div>
        <SubTabs
          active={sub}
          onChange={setSub}
          items={[
            { key: "tempvoice", label: "TempVoice 15-Button", icon: <Headphones className="h-3.5 w-3.5" /> },
            { key: "leveling", label: "Leveling & Role Shop", icon: <Trophy className="h-3.5 w-3.5" /> },
            { key: "music", label: "Music & 24/7 Radio", icon: <Radio className="h-3.5 w-3.5" /> },
          ]}
        />
      </div>

      {/* ===================== 1. TEMPVOICE ===================== */}
      {sub === "tempvoice" && (
        <div className="space-y-5">
          <div className="studio-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">Join-to-Create Hubs</h3>
                <p className="text-xs text-zinc-400">Member yang masuk ke Join Channel akan otomatis dibuatkan voice room pribadi.</p>
              </div>
              <button
                type="button"
                onClick={addHub}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-400"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Hub
              </button>
            </div>

            {tv.hubs.length === 0 && (
              <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-xs text-zinc-500">
                Belum ada Hub TempVoice. Klik &ldquo;Tambah Hub&rdquo; atau gunakan <code>/tempvoice setup</code> di Discord.
              </div>
            )}

            <div className="space-y-3">
              {tv.hubs.map((hub, idx) => (
                <div key={hub.id} className="rounded-xl border border-white/10 bg-zinc-950/60 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-sky-400">Hub #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => updateTv({ hubs: tv.hubs.filter((h) => h.id !== hub.id) })}
                      className="text-xs text-rose-400 hover:text-rose-300 inline-flex items-center gap-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus
                    </button>
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    <label className="text-xs text-zinc-400">
                      Join Voice Channel ID
                      <input
                        value={hub.joinChannelId}
                        onChange={(e) => {
                          const next = [...tv.hubs];
                          next[idx] = { ...hub, joinChannelId: e.target.value };
                          updateTv({ hubs: next });
                        }}
                        placeholder="ID Voice Channel"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                      />
                    </label>
                    <label className="text-xs text-zinc-400">
                      Kategori Tujuan ID
                      <input
                        value={hub.categoryId}
                        onChange={(e) => {
                          const next = [...tv.hubs];
                          next[idx] = { ...hub, categoryId: e.target.value };
                          updateTv({ hubs: next });
                        }}
                        placeholder="ID Kategori (opsional)"
                        className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                      />
                    </label>
                    <label className="text-xs text-zinc-400">
                      Template Nama Room
                      <input
                        value={hub.nameTemplate}
                        onChange={(e) => {
                          const next = [...tv.hubs];
                          next[idx] = { ...hub, nameTemplate: e.target.value };
                          updateTv({ hubs: next });
                        }}
                        className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="studio-card rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Keep-Alive, AFK Bot & Panel 15-Tombol</h3>
            <div className="grid gap-4 md:grid-cols-3">
              <label className="text-xs text-zinc-400">
                Grace Period Kosong (detik)
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={tv.emptyGraceSeconds}
                  onChange={(e) => updateTv({ emptyGraceSeconds: Number(e.target.value) || 15 })}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="text-xs text-zinc-400">
                Cooldown Buat Room (detik)
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={tv.createCooldownSeconds}
                  onChange={(e) => updateTv({ createCooldownSeconds: Number(e.target.value) || 3 })}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="flex items-center gap-2 pt-5 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={tv.allowAnyBotStay}
                  onChange={(e) => updateTv({ allowAnyBotStay: e.target.checked })}
                  className="rounded border-white/20"
                />
                Izinkan semua Bot Musik/AFK menjaga room tetap hidup
              </label>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="text-xs text-zinc-400">
                Judul Panel Control Interface
                <input
                  value={tv.panelTitle}
                  onChange={(e) => updateTv({ panelTitle: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="text-xs text-zinc-400">
                Whitelist Bot IDs (pisah koma)
                <input
                  value={tv.stayBotIds.join(", ")}
                  onChange={(e) =>
                    updateTv({
                      stayBotIds: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="1234567890, 9876543210"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-end gap-3 border-t border-white/10 pt-4">
              <label className="flex-1 text-xs text-zinc-400">
                Kirim Panel 15-Tombol ke Channel
                <select
                  value={panelChannelId}
                  onChange={(e) => setPanelChannelId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                >
                  <option value="">-- Pilih Channel Teks --</option>
                  {textChannels.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={sendingPanel}
                onClick={() => void sendTempVoicePanel()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-400 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> {sendingPanel ? "Mengirim..." : "Kirim Panel ke Discord"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== 2. LEVELING & ROLE SHOP ===================== */}
      {sub === "leveling" && (
        <div className="space-y-5">
          <div className="studio-card rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">3-Track XP, Multiplier & Level Points</h3>
            <div className="grid gap-4 md:grid-cols-3">
              <label className="text-xs text-zinc-400">
                Channel Pengumuman Level-Up
                <select
                  value={lv.announceChannelId}
                  onChange={(e) => updateLv({ announceChannelId: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                >
                  <option value="">-- Channel tempat chat aktif --</option>
                  {textChannels.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-zinc-400">
                Chat XP (Min / Max)
                <div className="mt-1 flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={lv.chatXpMin}
                    onChange={(e) => updateLv({ chatXpMin: Number(e.target.value) || 8 })}
                    className="w-1/2 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={lv.chatXpMax}
                    onChange={(e) => updateLv({ chatXpMax: Number(e.target.value) || 15 })}
                    className="w-1/2 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                  />
                </div>
              </label>
              <label className="text-xs text-zinc-400">
                Voice XP per Menit
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={lv.voiceXpPerMinute}
                  onChange={(e) => updateLv({ voiceXpPerMinute: Number(e.target.value) || 6 })}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="text-xs text-zinc-400">
                XP Multiplier Event (contoh: 1.5 atau 2)
                <input
                  type="number"
                  step="0.1"
                  min={0.5}
                  max={10}
                  value={lv.xpMultiplier}
                  onChange={(e) => updateLv({ xpMultiplier: Number(e.target.value) || 1 })}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="text-xs text-zinc-400">
                Poin per Level-Up
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={lv.pointsPerLevelUp}
                  onChange={(e) => updateLv({ pointsPerLevelUp: Number(e.target.value) || 1 })}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="text-xs text-zinc-400">
                Max Stack Hari Custom Role
                <input
                  type="number"
                  min={7}
                  max={365}
                  value={lv.maxStackDays}
                  onChange={(e) => updateLv({ maxStackDays: Number(e.target.value) || 60 })}
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-6 pt-1">
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={lv.enableVoicePairStreaks}
                  onChange={(e) => updateLv({ enableVoicePairStreaks: e.target.checked })}
                />
                Aktifkan Voice Pair Streaks (API nongkrong bareng)
              </label>
              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={lv.enableAnimatedLevelUpGif}
                  onChange={(e) => updateLv({ enableAnimatedLevelUpGif: e.target.checked })}
                />
                Kartu Level-Up Visual
              </label>
            </div>
          </div>

          <div className="studio-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Paket Custom Role Shop (Tukar Level Points)</h3>
              <button
                type="button"
                onClick={() =>
                  updateLv({
                    shopPackages: [
                      ...lv.shopPackages,
                      { id: `pkg-${Date.now().toString(36)}`, label: "✨ Paket Baru", days: 7, costPoints: 25 },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-xl bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-400"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah Paket
              </button>
            </div>
            <div className="space-y-2">
              {lv.shopPackages.map((pkg, i) => (
                <div key={pkg.id} className="grid gap-2 rounded-xl border border-white/10 bg-zinc-950/60 p-3 md:grid-cols-4">
                  <input
                    value={pkg.label}
                    onChange={(e) => {
                      const next = [...lv.shopPackages];
                      next[i] = { ...pkg, label: e.target.value };
                      updateLv({ shopPackages: next });
                    }}
                    className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={pkg.days}
                    onChange={(e) => {
                      const next = [...lv.shopPackages];
                      next[i] = { ...pkg, days: Number(e.target.value) || 7 };
                      updateLv({ shopPackages: next });
                    }}
                    placeholder="Durasi (hari)"
                    className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={pkg.costPoints}
                    onChange={(e) => {
                      const next = [...lv.shopPackages];
                      next[i] = { ...pkg, costPoints: Number(e.target.value) || 10 };
                      updateLv({ shopPackages: next });
                    }}
                    placeholder="Harga Poin"
                    className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => updateLv({ shopPackages: lv.shopPackages.filter((x) => x.id !== pkg.id) })}
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
                  >
                    Hapus
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================== 3. MUSIC & 24/7 RADIO ===================== */}
      {sub === "music" && (
        <div className="studio-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Music & 24/7 Radio (100% Free — Tanpa Paywall VIP)</h3>
              <p className="text-xs text-zinc-400">
                Didukung DisTube v5, yt-dlp (PO Token/Cookies/Proxy), Local StreamRelay, SoundCloud Fallback, & LRCLIB Lyrics.
              </p>
            </div>
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-300">
              100% FREE ENGINE
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="text-xs text-zinc-400">
              Prefix Default Server
              <input
                value={mu.defaultPrefix}
                maxLength={8}
                onChange={(e) => updateMu({ defaultPrefix: e.target.value || "m!" })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Nama Radio Default
              <input
                value={mu.defaultRadioName}
                maxLength={40}
                onChange={(e) => updateMu({ defaultRadioName: e.target.value })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Default Volume Awal ({mu.defaultVolume}%)
              <input
                type="range"
                min={1}
                max={150}
                value={mu.defaultVolume}
                onChange={(e) => updateMu({ defaultVolume: Number(e.target.value) })}
                className="mt-2 w-full accent-sky-500"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Maksimal Panjang Antrean
              <input
                type="number"
                min={10}
                max={1000}
                value={mu.maxQueueLength}
                onChange={(e) => updateMu({ maxQueueLength: Number(e.target.value) || 250 })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="text-xs text-zinc-400">
              DJ Role (Opsional)
              <select
                value={mu.djRoleId}
                onChange={(e) => updateMu({ djRoleId: e.target.value })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white"
              >
                <option value="">-- Bebas Semua Member --</option>
                {discordMeta.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    @{r.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-3 border-t border-white/10 pt-4 md:grid-cols-2">
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={mu.allowPersonalPrefix}
                onChange={(e) => updateMu({ allowPersonalPrefix: e.target.checked })}
              />
              Izinkan member membuat Personal Prefix sendiri (<code>/prefix pribadi</code>)
            </label>
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={mu.allowCustomProfileTrigger}
                onChange={(e) => updateMu({ allowCustomProfileTrigger: e.target.checked })}
              />
              Izinkan Custom Profile Trigger di chat (<code>/card-style trigger</code>)
            </label>
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={mu.enable247Default}
                onChange={(e) => updateMu({ enable247Default: e.target.checked })}
              />
              Aktifkan Mode 24/7 Radio secara default
            </label>
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={mu.enableAutoplayDefault}
                onChange={(e) => updateMu({ enableAutoplayDefault: e.target.checked })}
              />
              Aktifkan Autoplay lagu terkait secara default
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
