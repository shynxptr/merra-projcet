import { useState } from "react";
import type { GuildConfig } from "@merra/shared";
import { ArrowUp, ArrowDown, Globe, ShieldAlert, Sliders } from "lucide-react";

interface Props {
  config: GuildConfig;
  channels: Array<{ id: string; name: string }>;
  onChange: (next: GuildConfig) => void;
}

export function Phase2StudioTab({ config, channels, onChange }: Props) {
  const [section, setSection] = useState<"public" | "community" | "tickets" | "booster" | "readonly" | "phase3">("public");
  const p2 = config.phase2;
  const p3 = config.phase3;

  const updateP2 = (patch: Partial<GuildConfig["phase2"]>) => {
    onChange({ ...config, phase2: { ...p2, ...patch } });
  };

  const updateP3 = (patch: Partial<GuildConfig["phase3"]>) => {
    onChange({ ...config, phase3: { ...p3, ...patch } });
  };

  const movePublicSection = (idx: number, dir: -1 | 1) => {
    const arr = [...p2.publicSite.sections];
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    updateP2({ publicSite: { ...p2.publicSite, sections: arr } });
  };

  const togglePublicSection = (idx: number) => {
    const arr = p2.publicSite.sections.map((s, i) => (i === idx ? { ...s, enabled: !s.enabled } : s));
    updateP2({ publicSite: { ...p2.publicSite, sections: arr } });
  };

  const readOnlyModules = ["rolehub", "tickets", "profiles", "booster", "giveaways", "song_wall", "memories"];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["public", "🌐 Public Site & Slug"],
            ["community", "🎵 Community & Playlist"],
            ["tickets", "🎫 Helpdesk & Tiket"],
            ["booster", "💎 Booster & Profil"],
            ["readonly", "🔒 Read-Only & Quiet Hours"],
            ["phase3", "🚀 Fase 3: TempVoice, Level & Music"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setSection(k)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              section === k ? "bg-indigo-600 text-white" : "border border-white/10 bg-zinc-900/60 text-zinc-300 hover:bg-white/10"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {section === "public" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Globe className="h-4 w-4 text-indigo-400" /> Pengaturan Etalase Publik (Tanpa Login)
            </h3>
            <label className="flex items-center justify-between text-xs text-zinc-300">
              <span>Aktifkan Halaman Publik Visitor</span>
              <input
                type="checkbox"
                checked={p2.publicSite.enabled}
                onChange={(e) => updateP2({ publicSite: { ...p2.publicSite, enabled: e.target.checked } })}
              />
            </label>
            <div>
              <label className="text-xs text-zinc-400">Custom Short Slug (/s/nama-server)</label>
              <input
                value={p2.publicSite.slug}
                onChange={(e) => updateP2({ publicSite: { ...p2.publicSite, slug: e.target.value } })}
                placeholder="misal: merra-lounge"
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400">Link Invite Discord</label>
              <input
                value={p2.publicSite.inviteUrl}
                onChange={(e) => updateP2({ publicSite: { ...p2.publicSite, inviteUrl: e.target.value } })}
                placeholder="https://discord.gg/..."
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400">Deskripsi Hero</label>
              <textarea
                rows={3}
                value={p2.publicSite.heroDescription}
                onChange={(e) => updateP2({ publicSite: { ...p2.publicSite, heroDescription: e.target.value } })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400">Custom Footer</label>
              <input
                value={p2.publicSite.footerText}
                onChange={(e) => updateP2({ publicSite: { ...p2.publicSite, footerText: e.target.value } })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-2.5">
            <h3 className="text-sm font-bold text-white">🔀 Urutan & Visibilitas Seksi Halaman Publik</h3>
            <p className="text-xs text-zinc-400">Nyalakan/matikan atau geser urutan seksi yang tampil untuk Visitor.</p>
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {p2.publicSite.sections.map((sec, idx) => (
                <div key={sec.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2">
                  <label className="flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                    <input type="checkbox" checked={sec.enabled} onChange={() => togglePublicSection(idx)} />
                    <span>{sec.label}</span>
                  </label>
                  <div className="flex gap-1">
                    <button onClick={() => movePublicSection(idx, -1)} className="rounded p-1 text-zinc-400 hover:bg-white/10">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => movePublicSection(idx, 1)} className="rounded p-1 text-zinc-400 hover:bg-white/10">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === "community" && (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 grid gap-4 md:grid-cols-2">
          <div>
            <label className="text-xs text-zinc-400">Channel #playlist</label>
            <select
              value={p2.community.playlistChannelId}
              onChange={(e) => updateP2({ community: { ...p2.community, playlistChannelId: e.target.value } })}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="">— Pilih Channel —</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>#{ch.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-zinc-400">Mode Tampilan #playlist di Discord</label>
            <select
              value={p2.community.playlistRenderMode}
              onChange={(e) => updateP2({ community: { ...p2.community, playlistRenderMode: e.target.value as "canvas" | "embed" } })}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="canvas">💿 Canvas Vinyl Track Card (PNG)</option>
              <option value="embed">📋 Classic Embed</option>
            </select>
          </div>
          <div>
            <label className="text-xs text-zinc-400">Channel #showcase (Auto-Thread)</label>
            <select
              value={p2.community.showcaseChannelId}
              onChange={(e) => updateP2({ community: { ...p2.community, showcaseChannelId: e.target.value } })}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="">— Pilih Channel —</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>#{ch.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-zinc-400">Bonus Peluang Booster di Giveaway</label>
            <input
              type="number"
              min={1}
              max={10}
              value={p2.community.giveawayDefaultBonusBooster}
              onChange={(e) => updateP2({ community: { ...p2.community, giveawayDefaultBonusBooster: Number(e.target.value) || 2 } })}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
        </div>
      )}

      {section === "tickets" && (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 grid gap-4 md:grid-cols-2">
          <div>
            <label className="text-xs text-zinc-400">Pesan Jam Aktif Staff (Concierge)</label>
            <input
              value={p2.tickets.operatingHours.offHoursNotice}
              onChange={(e) =>
                updateP2({
                  tickets: {
                    ...p2.tickets,
                    operatingHours: { ...p2.tickets.operatingHours, offHoursNotice: e.target.value },
                  },
                })
              }
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400">Retensi Transkrip Otomatis (Hari, 0 = Selamanya)</label>
            <input
              type="number"
              min={0}
              max={3650}
              value={p2.tickets.transcriptRetentionDays}
              onChange={(e) => updateP2({ tickets: { ...p2.tickets, transcriptRetentionDays: Number(e.target.value) || 0 } })}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <label className="flex items-center justify-between text-xs text-zinc-300">
            <span>Tampilkan Badge Rating Kepuasan di Publik</span>
            <input
              type="checkbox"
              checked={p2.tickets.showPublicRatingBadge}
              onChange={(e) => updateP2({ tickets: { ...p2.tickets, showPublicRatingBadge: e.target.checked } })}
            />
          </label>
          <label className="flex items-center justify-between text-xs text-zinc-300">
            <span>Aktifkan Info Jam Operasional Staff</span>
            <input
              type="checkbox"
              checked={p2.tickets.operatingHours.enabled}
              onChange={(e) =>
                updateP2({
                  tickets: {
                    ...p2.tickets,
                    operatingHours: { ...p2.tickets.operatingHours, enabled: e.target.checked },
                  },
                })
              }
            />
          </label>
        </div>
      )}

      {section === "booster" && (
        <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 grid gap-4 md:grid-cols-2">
          <div>
            <label className="text-xs text-zinc-400">Slot Berbagi Role ke Teman</label>
            <input
              type="number"
              min={0}
              max={5}
              value={p2.booster.maxSharedFriends}
              onChange={(e) => updateP2({ booster: { ...p2.booster, maxSharedFriends: Number(e.target.value) || 0 } })}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400">Masa Tenggang Arsip Role (Hari)</label>
            <input
              type="number"
              min={0}
              max={30}
              value={p2.booster.gracePeriodDays}
              onChange={(e) => updateP2({ booster: { ...p2.booster, gracePeriodDays: Number(e.target.value) || 3 } })}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="text-xs text-zinc-400">Channel #intro (Kartu Kenalan)</label>
            <select
              value={p2.profiles.introChannelId}
              onChange={(e) => updateP2({ profiles: { ...p2.profiles, introChannelId: e.target.value } })}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="">— Pilih Channel —</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>#{ch.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-zinc-400">Channel #ulang-tahun (Ucapan & Ultah)</label>
            <select
              value={p2.profiles.birthdayChannelId}
              onChange={(e) => updateP2({ profiles: { ...p2.profiles, birthdayChannelId: e.target.value } })}
              className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
            >
              <option value="">— Pilih Channel —</option>
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>#{ch.name}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {section === "readonly" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-400" /> Mode Read-Only per Modul
            </h3>
            <p className="text-xs text-zinc-400">
              Saat diaktifkan, member tetap bisa melihat data tanpa bisa mengirim/mengubah (cocok saat maintenance).
            </p>
            <div className="grid grid-cols-2 gap-2">
              {readOnlyModules.map((mod) => (
                <label key={mod} className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2 text-xs text-zinc-200">
                  <span className="capitalize">{mod}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(p2.announcements.readOnlyModules[mod])}
                    onChange={(e) => {
                      const nextRo = { ...p2.announcements.readOnlyModules };
                      if (e.target.checked) nextRo[mod] = "Fitur ini sedang dijeda sementara untuk perawatan.";
                      else delete nextRo[mod];
                      updateP2({ announcements: { ...p2.announcements, readOnlyModules: nextRo } });
                    }}
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sliders className="h-4 w-4 text-indigo-400" /> Quiet Hours Pengingat DM Admin (WIB)
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-zinc-400">Mulai Jam Tenang</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={p2.announcements.quietHours.startHour}
                  onChange={(e) =>
                    updateP2({
                      announcements: {
                        ...p2.announcements,
                        quietHours: { ...p2.announcements.quietHours, startHour: Number(e.target.value) },
                      },
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="text-xs text-zinc-400">Selesai Jam Tenang</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={p2.announcements.quietHours.endHour}
                  onChange={(e) =>
                    updateP2({
                      announcements: {
                        ...p2.announcements,
                        quietHours: { ...p2.announcements.quietHours, endHour: Number(e.target.value) },
                      },
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>
            <div>
              <label className="text-xs text-zinc-400">Banner Maintenance Publik (opsional)</label>
              <input
                value={p2.publicSite.maintenanceBanner.text}
                onChange={(e) =>
                  updateP2({
                    publicSite: {
                      ...p2.publicSite,
                      maintenanceBanner: {
                        ...p2.publicSite.maintenanceBanner,
                        enabled: Boolean(e.target.value.trim()),
                        text: e.target.value,
                      },
                    },
                  })
                }
                placeholder="Kosongkan jika normal..."
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>
        </div>
      )}
      {section === "phase3" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">🔊 TempVoice 15-Button</h3>
            <div>
              <label className="text-xs text-zinc-400">Grace Period Anti-Reconnect (Detik)</label>
              <input
                type="number"
                min={0}
                max={300}
                value={p3.tempvoice.emptyGraceSeconds}
                onChange={(e) => updateP3({ tempvoice: { ...p3.tempvoice, emptyGraceSeconds: Number(e.target.value) || 15 } })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <label className="flex items-center justify-between text-xs text-zinc-300">
              <span>Izinkan Semua Bot Menjaga Room</span>
              <input
                type="checkbox"
                checked={p3.tempvoice.allowAnyBotStay}
                onChange={(e) => updateP3({ tempvoice: { ...p3.tempvoice, allowAnyBotStay: e.target.checked } })}
              />
            </label>
          </div>

          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">📊 3-Track Leveling & Role Shop</h3>
            <div>
              <label className="text-xs text-zinc-400">XP Multiplier (Event)</label>
              <input
                type="number"
                step={0.5}
                min={0.5}
                max={10}
                value={p3.leveling.xpMultiplier}
                onChange={(e) => updateP3({ leveling: { ...p3.leveling, xpMultiplier: Number(e.target.value) || 1 } })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400">Level Points per Level Up</label>
              <input
                type="number"
                min={0}
                max={100}
                value={p3.leveling.pointsPerLevelUp}
                onChange={(e) => updateP3({ leveling: { ...p3.leveling, pointsPerLevelUp: Number(e.target.value) || 1 } })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <label className="flex items-center justify-between text-xs text-zinc-300">
              <span>Aktifkan Voice Pair Streaks 🔥</span>
              <input
                type="checkbox"
                checked={p3.leveling.enableVoicePairStreaks}
                onChange={(e) => updateP3({ leveling: { ...p3.leveling, enableVoicePairStreaks: e.target.checked } })}
              />
            </label>
          </div>

          <div className="rounded-2xl border border-white/10 bg-zinc-900/50 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">📻 Free Music & Custom Prefix</h3>
            <div>
              <label className="text-xs text-zinc-400">Prefix Default Server</label>
              <input
                maxLength={8}
                value={p3.music.defaultPrefix}
                onChange={(e) => updateP3({ music: { ...p3.music, defaultPrefix: e.target.value || "m!" } })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-zinc-400">Nama Radio Default</label>
              <input
                maxLength={40}
                value={p3.music.defaultRadioName}
                onChange={(e) => updateP3({ music: { ...p3.music, defaultRadioName: e.target.value || "Merra Radio" } })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
            <label className="flex items-center justify-between text-xs text-zinc-300">
              <span>Izinkan Member Atur Prefix Pribadi</span>
              <input
                type="checkbox"
                checked={p3.music.allowPersonalPrefix}
                onChange={(e) => updateP3({ music: { ...p3.music, allowPersonalPrefix: e.target.checked } })}
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
