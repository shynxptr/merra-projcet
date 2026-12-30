import { useState } from "react";
import { Upload, Trash2, Sparkles, Image as ImageIcon } from "lucide-react";
import type {
  EmojiSlotDefinition,
  GuildConfig,
  UploadedAsset,
} from "@merra/shared";
import type { DiscordMeta } from "../lib/api.js";
import { SubTabs } from "../components/SubTabs.js";

interface AssetsEmojiTabProps {
  config: GuildConfig;
  assets: UploadedAsset[];
  emojiSlots: EmojiSlotDefinition[];
  discordMeta: DiscordMeta;
  onChange: (next: GuildConfig) => void;
  onUpload: (
    file: File,
    meta: {
      name: string;
      kind: UploadedAsset["kind"];
      registerDiscordEmoji: boolean;
      optimizeImage?: boolean;
    }
  ) => Promise<void>;
  onDelete: (assetId: string) => Promise<void>;
}

type AssetsSubTab = "library" | "upload" | "slots";

export function AssetsEmojiTab({
  config,
  assets,
  emojiSlots,
  discordMeta,
  onChange,
  onUpload,
  onDelete,
}: AssetsEmojiTabProps) {
  const [subTab, setSubTab] = useState<AssetsSubTab>("library");
  const [filterKind, setFilterKind] = useState<string>("all");
  const [kind, setKind] = useState<UploadedAsset["kind"]>("banner");
  const [name, setName] = useState("");
  const [registerEmoji, setRegisterEmoji] = useState(false);
  const [optimizeImage, setOptimizeImage] = useState(true);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [draggingOver, setDraggingOver] = useState(false);

  const handleFilesUpload = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setUploading(true);
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadProgress(`Uploading ${i + 1}/${files.length}: ${file.name}`);
        await onUpload(file, {
          name:
            files.length === 1 && name.trim()
              ? name.trim()
              : file.name.replace(/\.[^.]+$/, ""),
          kind,
          registerDiscordEmoji: registerEmoji || kind === "emoji" || kind === "icon",
          optimizeImage,
        });
      }
      setName("");
      setSubTab("library");
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const bindSlot = (
    slotKey: string,
    binding: GuildConfig["emojis"][string] | null
  ) => {
    const nextEmojis = { ...config.emojis };
    if (!binding) delete nextEmojis[slotKey];
    else nextEmojis[slotKey] = binding;
    onChange({ ...config, emojis: nextEmojis });
  };

  const filteredAssets =
    filterKind === "all" ? assets : assets.filter((a) => a.kind === filterKind);

  return (
    <div className="space-y-4">
      <SubTabs
        active={subTab}
        onChange={setSubTab}
        items={[
          {
            key: "library",
            label: "Media & Fonts Library",
            badge: assets.length,
            icon: <ImageIcon className="h-3.5 w-3.5" />,
          },
          {
            key: "upload",
            label: "Upload New",
            icon: <Upload className="h-3.5 w-3.5" />,
          },
          {
            key: "slots",
            label: "Emoji Slot Binder",
            badge: Object.keys(config.emojis).length,
            icon: <Sparkles className="h-3.5 w-3.5" />,
          },
        ]}
      />

      {/* Tab 1: Library */}
      {subTab === "library" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(["all", "banner", "background", "emoji", "icon", "font", "media"] as const).map(
                (k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilterKind(k)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium capitalize transition ${
                      filterKind === k
                        ? "border-white/25 bg-white/10 text-white"
                        : "border-white/[0.06] bg-white/[0.02] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {k}
                  </button>
                )
              )}
            </div>
            <button
              type="button"
              onClick={() => setSubTab("upload")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
            >
              <Upload className="h-3.5 w-3.5" /> Upload
            </button>
          </div>

          {filteredAssets.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 py-10 text-center text-xs text-zinc-500">
              No assets in this category yet. Click <strong>Upload</strong> to add PNG, GIF, WebP, or TTF/OTF files.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filteredAssets.map((asset) => (
                <div
                  key={asset.id}
                  className="group overflow-hidden rounded-xl border border-white/[0.07] bg-[#0d0e12] transition hover:border-white/20"
                >
                  <div className="checkerboard-bg relative flex h-28 items-center justify-center p-2.5">
                    {asset.kind === "font" ? (
                      <div className="flex flex-col items-center justify-center text-zinc-100">
                        <span className="text-3xl font-extrabold">Aa</span>
                        <span className="mt-0.5 text-[10px] uppercase tracking-widest text-zinc-400">
                          Font
                        </span>
                      </div>
                    ) : (
                      <img
                        src={asset.url}
                        alt={asset.name}
                        className="max-h-full max-w-full rounded object-contain"
                      />
                    )}
                    {asset.isAnimated && (
                      <span className="absolute left-2 top-2 rounded border border-emerald-400/30 bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        GIF
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void onDelete(asset.id)}
                      className="absolute right-2 top-2 rounded-lg border border-white/10 bg-black/75 p-1.5 text-zinc-400 opacity-0 transition hover:text-rose-400 group-hover:opacity-100"
                      title="Delete asset"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="border-t border-white/[0.06] p-2.5">
                    <p className="truncate text-xs font-semibold text-zinc-100">{asset.name}</p>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-500">
                      <span className="uppercase">{asset.kind}</span>
                      {asset.discordEmojiId ? (
                        <span className="text-emerald-400">App Emoji ✓</span>
                      ) : (
                        <span className="font-mono">{Math.round(asset.sizeBytes / 1024)} KB</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Upload New */}
      {subTab === "upload" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div>
            <h2 className="text-sm font-bold text-white">
              Upload PNG / GIF / WebP or Custom Font (.ttf / .otf)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Uploaded files immediately appear in your Library, Card Studio, and Emoji Binder.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">Asset Name (optional)</span>
              <input
                type="text"
                placeholder="e.g. welcome_bg, icon_rules, or MontserratBold"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white outline-none focus:border-white/25"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-zinc-400">Category</span>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as UploadedAsset["kind"])}
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white outline-none"
              >
                <option value="banner">Panel Banner (PNG / GIF)</option>
                <option value="background">Card Background (PNG / GIF)</option>
                <option value="emoji">Custom Emoji (Discord App Emoji)</option>
                <option value="icon">Custom Button Icon</option>
                <option value="font">Custom Font (.ttf / .otf)</option>
                <option value="media">General Media</option>
              </select>
            </label>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDraggingOver(true);
            }}
            onDragLeave={() => setDraggingOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDraggingOver(false);
              if (e.dataTransfer.files?.length) void handleFilesUpload(e.dataTransfer.files);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
              draggingOver
                ? "border-white/50 bg-white/[0.06]"
                : "border-white/10 bg-[#0d0e12]/70 hover:border-white/25"
            }`}
          >
            <Upload className="h-6 w-6 text-zinc-200" />
            <p className="mt-2.5 text-sm font-semibold text-white">
              {uploadProgress || "Drop 1 or multiple PNG, GIF, WebP, or TTF/OTF files here"}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Bulk upload supported · max 10 MB per file
            </p>
            <input
              type="file"
              multiple
              accept="image/png,image/gif,image/webp,image/jpeg,.ttf,.otf"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                if (e.target.files?.length) void handleFilesUpload(e.target.files);
                e.target.value = "";
              }}
            />
          </label>

          <div className="flex flex-wrap gap-5">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={registerEmoji || kind === "emoji" || kind === "icon"}
                onChange={(e) => setRegisterEmoji(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900"
              />
              Auto-upload to Discord Application Emojis
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={optimizeImage}
                onChange={(e) => setOptimizeImage(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-900"
              />
              Auto-Optimize oversized images (&gt;1600px)
            </label>
          </div>
        </section>
      )}

      {/* Tab 3: Emoji Slot Binder */}
      {subTab === "slots" && (
        <section className="studio-card rounded-2xl p-5">
          <h3 className="text-sm font-bold text-white">Custom Emoji & Icon Slot Binder</h3>
          <p className="mt-0.5 text-xs text-zinc-400">
            Map any bot icon slot to your own uploaded Discord Application Emoji, Server Emoji, or Unicode emoji.
          </p>

          <div className="mt-4 divide-y divide-white/[0.05]">
            {emojiSlots.map((slot) => {
              const bound = config.emojis[slot.key];
              return (
                <div
                  key={slot.key}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-[200px]">
                    <p className="text-xs font-semibold text-zinc-100">{slot.label}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      <code className="rounded bg-white/[0.04] px-1 py-0.5 text-zinc-300">
                        {slot.key}
                      </code>{" "}
                      · {slot.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      placeholder={`Fallback: ${slot.fallback}`}
                      value={bound?.value ?? ""}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) bindSlot(slot.key, null);
                        else
                          bindSlot(slot.key, {
                            slotKey: slot.key,
                            type: val.startsWith("<") ? "guild" : "unicode",
                            value: val,
                          });
                      }}
                      className="w-40 rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white outline-none"
                    />

                    <select
                      value=""
                      onChange={(e) => {
                        const val = e.target.value;
                        if (!val) return;
                        const [src, id] = val.split(":");
                        if (src === "asset") {
                          const a = assets.find((x) => x.id === id);
                          if (a && a.discordEmojiId && a.discordEmojiName) {
                            bindSlot(slot.key, {
                              slotKey: slot.key,
                              type: "application",
                              value: a.isAnimated
                                ? `<a:${a.discordEmojiName}:${a.discordEmojiId}>`
                                : `<:${a.discordEmojiName}:${a.discordEmojiId}>`,
                              emojiId: a.discordEmojiId,
                              emojiName: a.discordEmojiName,
                              animated: a.isAnimated,
                              previewUrl: a.url,
                            });
                          }
                        } else if (src === "guild") {
                          const ge = discordMeta.emojis.find((x) => x.id === id);
                          if (ge) {
                            bindSlot(slot.key, {
                              slotKey: slot.key,
                              type: "guild",
                              value: ge.value,
                              emojiId: ge.id,
                              emojiName: ge.name,
                              animated: ge.animated,
                              previewUrl: ge.url,
                            });
                          }
                        }
                      }}
                      className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-zinc-300 outline-none"
                    >
                      <option value="">Pick custom emoji...</option>
                      {assets
                        .filter((a) => a.discordEmojiId)
                        .map((a) => (
                          <option key={a.id} value={`asset:${a.id}`}>
                            [Uploaded] :{a.discordEmojiName}:
                          </option>
                        ))}
                      {discordMeta.emojis.map((ge) => (
                        <option key={ge.id} value={`guild:${ge.id}`}>
                          [Server] :{ge.name}:
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
