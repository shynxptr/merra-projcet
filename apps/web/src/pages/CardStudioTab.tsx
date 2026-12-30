import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Trash2,
  RefreshCw,
  Copy,
  Upload,
  Move,
  AlignCenterHorizontal,
  AlignCenterVertical,
  Sparkles,
  Image as ImageIcon,
  UserCircle2,
  Tag,
  Type,
  Layers,
  Download,
  Crosshair,
} from "lucide-react";
import {
  createNeutralWelcomeCard,
  type CardDesign,
  type GuildConfig,
  type UploadedAsset,
} from "@merra/shared";
import { api } from "../lib/api.js";
import { ColorPickerField } from "../components/ColorPickerField.js";
import { SubTabs } from "../components/SubTabs.js";

interface CardStudioTabProps {
  guildId: string;
  config: GuildConfig;
  assets: UploadedAsset[];
  onChange: (next: GuildConfig) => void;
  onQuickUpload: (
    file: File,
    meta: { name: string; kind: UploadedAsset["kind"]; registerDiscordEmoji: boolean }
  ) => Promise<UploadedAsset>;
}

type DragTarget =
  | { kind: "avatar" }
  | { kind: "badge" }
  | { kind: "glass" }
  | { kind: "image"; index: number }
  | { kind: "text"; index: number }
  | null;

type CardSubTab = "background" | "overlays" | "avatar" | "badge" | "text";

export function CardStudioTab({
  guildId,
  config,
  assets,
  onChange,
  onQuickUpload,
}: CardStudioTabProps) {
  const cardIds = Object.keys(config.cards);
  const [selectedId, setSelectedId] = useState<string>(cardIds[0] || "welcome.join");
  const [cardSearch, setCardSearch] = useState("");
  const [inspectorTab, setInspectorTab] = useState<CardSubTab>("background");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [showGuides, setShowGuides] = useState(true);
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [snapGrid, setSnapGrid] = useState(true);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [uploadingFont, setUploadingFont] = useState(false);
  const [showMockBar, setShowMockBar] = useState(false);
  const [mockVars, setMockVars] = useState({
    display_name: "Merra Member",
    username: "merra_member",
    member_count: "373",
  });
  const stageRef = useRef<HTMLDivElement | null>(null);

  const card: CardDesign = config.cards[selectedId] ?? createNeutralWelcomeCard();
  const imageAssets = assets.filter((a) => a.kind !== "font");
  const fontAssets = assets.filter((a) => a.kind === "font");
  const selectedBgAsset =
    card.background.type === "asset" && card.background.assetId
      ? imageAssets.find((a) => a.id === card.background.assetId) ?? null
      : null;
  const isPureAnimatedGif =
    Boolean(selectedBgAsset?.isAnimated) &&
    !card.avatar.enabled &&
    !card.badge.enabled &&
    card.textLayers.length === 0;

  const swatches = [
    { label: "Primary", hex: config.brand.primaryColor },
    { label: "Secondary", hex: config.brand.secondaryColor },
    { label: "Danger", hex: config.brand.dangerColor },
    { label: "Surface", hex: config.brand.surfaceColor },
  ];

  const updateCard = (next: CardDesign) => {
    onChange({
      ...config,
      cards: {
        ...config.cards,
        [next.id]: next,
      },
    });
  };

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      setRendering(true);
      try {
        const url = await api.renderCardPreview(guildId, card, mockVars);
        if (active) {
          setPreviewUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
        } else {
          URL.revokeObjectURL(url);
        }
      } catch {
        // ignore transient preview errors
      } finally {
        if (active) setRendering(false);
      }
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [guildId, JSON.stringify(card), JSON.stringify(mockVars)]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragTarget || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    let x = Math.round(((e.clientX - rect.left) / rect.width) * card.width);
    let y = Math.round(((e.clientY - rect.top) / rect.height) * card.height);
    if (snapGrid) {
      x = Math.round(x / 10) * 10;
      y = Math.round(y / 10) * 10;
    }
    const clampedX = Math.max(0, Math.min(card.width, x));
    const clampedY = Math.max(0, Math.min(card.height, y));

    if (dragTarget.kind === "avatar") {
      updateCard({ ...card, avatar: { ...card.avatar, x: clampedX, y: clampedY } });
    } else if (dragTarget.kind === "badge") {
      updateCard({ ...card, badge: { ...card.badge, x: clampedX, y: clampedY } });
    } else if (dragTarget.kind === "glass") {
      const g = card.glassBox ?? {
        enabled: true,
        x: 245,
        y: 62,
        width: 700,
        height: 196,
        borderRadius: 20,
        color: "#0B0C10",
        opacity: 0.55,
        borderColor: "#FFFFFF",
        borderOpacity: 0.14,
      };
      updateCard({
        ...card,
        glassBox: {
          ...g,
          x: Math.max(0, clampedX - Math.round(g.width / 2)),
          y: Math.max(0, clampedY - Math.round(g.height / 2)),
        },
      });
    } else if (dragTarget.kind === "image") {
      const next = [...(card.imageLayers ?? [])];
      if (next[dragTarget.index]) {
        next[dragTarget.index] = { ...next[dragTarget.index], x: clampedX, y: clampedY };
        updateCard({ ...card, imageLayers: next });
      }
    } else if (dragTarget.kind === "text") {
      const next = [...card.textLayers];
      if (next[dragTarget.index]) {
        next[dragTarget.index] = { ...next[dragTarget.index], x: clampedX, y: clampedY };
        updateCard({ ...card, textLayers: next });
      }
    }
  };

  const createNewCard = () => {
    const id = `custom.card_${Date.now().toString().slice(-4)}`;
    const fresh: CardDesign = {
      ...createNeutralWelcomeCard(),
      id,
      moduleId: "custom",
      name: `Custom Card (${id.slice(-4)})`,
    };
    updateCard(fresh);
    setSelectedId(id);
  };

  const duplicateCard = () => {
    const id = `${card.moduleId}.copy_${Date.now().toString().slice(-4)}`;
    const copy: CardDesign = {
      ...structuredClone(card),
      id,
      name: `${card.name} (Copy)`,
    };
    updateCard(copy);
    setSelectedId(id);
  };

  const deleteCard = () => {
    if (Object.keys(config.cards).length <= 1) return;
    const nextCards = { ...config.cards };
    delete nextCards[card.id];
    const remaining = Object.keys(nextCards);
    onChange({ ...config, cards: nextCards });
    setSelectedId(remaining[0]);
  };

  const addTextLayer = () => {
    updateCard({
      ...card,
      textLayers: [
        ...card.textLayers,
        {
          id: `txt-${Date.now()}`,
          text: "Custom Text · {username}",
          x: Math.round(card.width * 0.28),
          y: Math.round(card.height * 0.82),
          fontSize: 22,
          fontWeight: "600",
          fontFamily: "sans-serif",
          color: "#FFFFFF",
          align: "left",
          letterSpacing: 0,
          shadowColor: "#000000",
          shadowBlur: 6,
        },
      ],
    });
  };

  const handleInlineBgUpload = async (file: File) => {
    setUploadingBg(true);
    try {
      const asset = await onQuickUpload(file, {
        name: `${card.name}_bg`,
        kind: "background",
        registerDiscordEmoji: false,
      });
      updateCard({
        ...card,
        background: { ...card.background, type: "asset", assetId: asset.id },
      });
    } finally {
      setUploadingBg(false);
    }
  };

  const handleInlineFontUpload = async (file: File) => {
    setUploadingFont(true);
    try {
      const cleanName =
        file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "CustomFont";
      await onQuickUpload(file, {
        name: cleanName,
        kind: "font",
        registerDiscordEmoji: false,
      });
    } finally {
      setUploadingFont(false);
    }
  };

  const applyLayoutStarter = (
    preset: "left_avatar" | "centered" | "right_avatar" | "pure_banner"
  ) => {
    const w = card.width;
    const h = card.height;
    if (preset === "pure_banner") {
      updateCard({
        ...card,
        avatar: { ...card.avatar, enabled: false },
        badge: { ...card.badge, enabled: false },
        textLayers: [],
      });
      return;
    }

    const baseLayers =
      card.textLayers.length > 0
        ? card.textLayers
        : createNeutralWelcomeCard().textLayers;

    if (preset === "left_avatar") {
      updateCard({
        ...card,
        avatar: { ...card.avatar, enabled: true, x: Math.round(w * 0.16), y: Math.round(h * 0.5) },
        badge: { ...card.badge, enabled: true, x: Math.round(w * 0.83), y: Math.round(h * 0.16) },
        textLayers: baseLayers.map((l, i) => ({
          ...l,
          align: "left",
          x: Math.round(w * 0.28),
          y: Math.round(h * (0.36 + i * 0.17)),
        })),
      });
    } else if (preset === "right_avatar") {
      updateCard({
        ...card,
        avatar: { ...card.avatar, enabled: true, x: Math.round(w * 0.84), y: Math.round(h * 0.5) },
        badge: { ...card.badge, enabled: true, x: Math.round(w * 0.17), y: Math.round(h * 0.16) },
        textLayers: baseLayers.map((l, i) => ({
          ...l,
          align: "right",
          x: Math.round(w * 0.72),
          y: Math.round(h * (0.36 + i * 0.17)),
        })),
      });
    } else if (preset === "centered") {
      updateCard({
        ...card,
        avatar: {
          ...card.avatar,
          enabled: true,
          x: Math.round(w * 0.5),
          y: Math.round(h * 0.34),
          size: Math.min(card.avatar.size, Math.round(h * 0.42)),
        },
        badge: { ...card.badge, enabled: true, x: Math.round(w * 0.84), y: Math.round(h * 0.15) },
        textLayers: baseLayers.map((l, i) => ({
          ...l,
          align: "center",
          x: Math.round(w * 0.5),
          y: Math.round(h * (0.68 + i * 0.12)),
        })),
      });
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Card Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            placeholder="Filter cards..."
            value={cardSearch}
            onChange={(e) => setCardSearch(e.target.value)}
            className="w-28 rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-2 text-xs text-zinc-200 outline-none focus:border-white/25"
          />
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="rounded-xl border border-white/[0.08] bg-[#111217] px-3 py-2 text-xs font-medium text-white outline-none"
          >
            {Object.values(config.cards)
              .filter(
                (c) =>
                  !cardSearch.trim() ||
                  c.name.toLowerCase().includes(cardSearch.toLowerCase()) ||
                  c.id.toLowerCase().includes(cardSearch.toLowerCase())
              )
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.id})
                </option>
              ))}
          </select>
          <input
            type="text"
            value={card.name}
            onChange={(e) => updateCard({ ...card, name: e.target.value })}
            className="w-40 rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-2 text-xs text-zinc-200 outline-none"
            placeholder="Card name"
          />
          <button
            type="button"
            onClick={createNewCard}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.05] px-2.5 py-2 text-xs font-medium text-white hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" /> New
          </button>
          <button
            type="button"
            onClick={duplicateCard}
            className="rounded-xl border border-white/[0.08] bg-[#111217] p-2 text-zinc-300 hover:bg-white/10"
            title="Duplicate card"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          {Object.keys(config.cards).length > 1 && (
            <button
              type="button"
              onClick={deleteCard}
              className="rounded-xl border border-white/[0.08] bg-[#111217] p-2 text-zinc-400 hover:text-rose-400"
              title="Delete card"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-zinc-400">
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={snapGrid}
              onChange={(e) => setSnapGrid(e.target.checked)}
            />
            Snap 10px
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={showGuides}
              onChange={(e) => setShowGuides(e.target.checked)}
            />
            Handles
          </label>
          <button
            type="button"
            onClick={() => setShowCrosshair((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
              showCrosshair
                ? "border-white/25 bg-white/10 text-white"
                : "border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
            }`}
            title="Toggle Center Crosshair & Rule-of-Thirds Grid"
          >
            <Crosshair className="h-3 w-3" /> Grid
          </button>
          <button
            type="button"
            disabled={!previewUrl}
            onClick={() => {
              if (!previewUrl) return;
              const a = document.createElement("a");
              a.href = previewUrl;
              a.download = `${card.name.replace(/[^a-zA-Z0-9_-]/g, "_") || card.id}.png`;
              a.click();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-40"
            title="Download rendered card as PNG"
          >
            <Download className="h-3 w-3" /> PNG
          </button>
          <button
            type="button"
            onClick={() => setShowMockBar((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
              showMockBar
                ? "border-white/25 bg-white/10 text-white"
                : "border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Mock Data
          </button>
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw className={`h-3.5 w-3.5 ${rendering ? "animate-spin text-indigo-400" : ""}`} />
            {rendering ? "Rendering..." : "Synced"}
          </span>
        </div>
      </div>

      {showMockBar && (
        <div className="studio-card grid grid-cols-1 gap-2.5 rounded-xl p-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-zinc-400">Test {"{display_name}"}</span>
            <input
              type="text"
              value={mockVars.display_name}
              onChange={(e) => setMockVars((m) => ({ ...m, display_name: e.target.value }))}
              className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-zinc-400">Test {"{username}"}</span>
            <input
              type="text"
              value={mockVars.username}
              onChange={(e) => setMockVars((m) => ({ ...m, username: e.target.value }))}
              className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-zinc-400">Test {"{member_count}"}</span>
            <input
              type="text"
              value={mockVars.member_count}
              onChange={(e) => setMockVars((m) => ({ ...m, member_count: e.target.value }))}
              className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
            />
          </label>
        </div>
      )}

      {/* Live Preview Stage (Always Visible) */}
      <div className="studio-card overflow-hidden rounded-2xl p-3.5">
        <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <Move className="h-3.5 w-3.5 text-zinc-300" /> Drag handles on canvas (click handle to jump to its tab)
          </span>
          <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
            {card.width} × {card.height}px
          </span>
        </div>

        <div className="studio-dot-grid flex items-center justify-center overflow-hidden rounded-xl border border-white/[0.06] p-4">
          <div
            ref={stageRef}
            onPointerMove={handlePointerMove}
            onPointerUp={() => setDragTarget(null)}
            onPointerLeave={() => setDragTarget(null)}
            className="relative select-none"
            style={{
              width: "100%",
              maxWidth: `${Math.min(card.width, 760)}px`,
              aspectRatio: `${card.width} / ${card.height}`,
            }}
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Live card preview"
                draggable={false}
                className="h-full w-full rounded-xl object-contain shadow-2xl"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-xs text-zinc-500">
                Generating preview...
              </div>
            )}

            {/* Center Crosshair & Rule-of-Thirds Guides */}
            {showCrosshair && (
              <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
                <div className="absolute bottom-0 left-1/2 top-0 w-px bg-cyan-400/50" />
                <div className="absolute left-0 right-0 top-1/2 h-px bg-cyan-400/50" />
                <div className="absolute bottom-0 left-1/3 top-0 w-px bg-white/15" />
                <div className="absolute bottom-0 left-2/3 top-0 w-px bg-white/15" />
                <div className="absolute left-0 right-0 top-1/3 h-px bg-white/15" />
                <div className="absolute left-0 right-0 top-2/3 h-px bg-white/15" />
              </div>
            )}

            {showGuides && (
              <>
                {card.avatar.enabled && (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: "avatar" });
                      setInspectorTab("avatar");
                    }}
                    style={{
                      left: `${(card.avatar.x / card.width) * 100}%`,
                      top: `${(card.avatar.y / card.height) * 100}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border border-indigo-400 bg-indigo-500/35 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur active:cursor-grabbing"
                  >
                    Avatar
                  </button>
                )}

                {card.badge.enabled && (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: "badge" });
                      setInspectorTab("badge");
                    }}
                    style={{
                      left: `${(card.badge.x / card.width) * 100}%`,
                      top: `${(card.badge.y / card.height) * 100}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border border-emerald-400 bg-emerald-500/35 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur active:cursor-grabbing"
                  >
                    Badge
                  </button>
                )}

                {card.glassBox?.enabled && (
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: "glass" });
                      setInspectorTab("overlays");
                    }}
                    style={{
                      left: `${((card.glassBox.x + card.glassBox.width / 2) / card.width) * 100}%`,
                      top: `${((card.glassBox.y + card.glassBox.height / 2) / card.height) * 100}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab rounded border border-sky-400/80 bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-sky-100 backdrop-blur active:cursor-grabbing"
                  >
                    Glass
                  </button>
                )}

                {(card.imageLayers ?? []).map((imgLayer, idx) => (
                  <button
                    key={imgLayer.id}
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: "image", index: idx });
                      setInspectorTab("overlays");
                    }}
                    style={{
                      left: `${(imgLayer.x / card.width) * 100}%`,
                      top: `${(imgLayer.y / card.height) * 100}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab rounded border border-fuchsia-400/80 bg-fuchsia-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-100 backdrop-blur active:cursor-grabbing"
                  >
                    Img{idx + 1}
                  </button>
                ))}

                {card.textLayers.map((layer, idx) => (
                  <button
                    key={layer.id}
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDragTarget({ kind: "text", index: idx });
                      setInspectorTab("text");
                    }}
                    style={{
                      left: `${(layer.x / card.width) * 100}%`,
                      top: `${(layer.y / card.height) * 100}%`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab rounded border border-amber-400/80 bg-amber-500/30 px-1.5 py-0.5 text-[10px] font-semibold text-amber-100 backdrop-blur active:cursor-grabbing"
                  >
                    T{idx + 1}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Compact Tabbed Inspector */}
      <SubTabs
        active={inspectorTab}
        onChange={setInspectorTab}
        items={[
          { key: "background", label: "Background & Size", icon: <ImageIcon className="h-3.5 w-3.5" /> },
          {
            key: "overlays",
            label: "Overlays & Glass",
            badge: (card.imageLayers?.length ?? 0) + (card.glassBox?.enabled ? 1 : 0),
            icon: <Layers className="h-3.5 w-3.5" />,
          },
          {
            key: "avatar",
            label: "Avatar",
            badge: card.avatar.enabled ? "ON" : "OFF",
            icon: <UserCircle2 className="h-3.5 w-3.5" />,
          },
          {
            key: "badge",
            label: "Badge Pill",
            badge: card.badge.enabled ? "ON" : "OFF",
            icon: <Tag className="h-3.5 w-3.5" />,
          },
          {
            key: "text",
            label: "Text Layers",
            badge: card.textLayers.length,
            icon: <Type className="h-3.5 w-3.5" />,
          },
        ]}
      />

      {/* Inspector Tab 1: Background & Size */}
      {inspectorTab === "background" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          {/* Quick Layout Arrange (positions only — preserves all custom colors, fonts & PNG/GIF!) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
            <span className="text-[11px] font-medium text-zinc-400">
              Layout Arrange (positions only):
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: "left_avatar", label: "Left Avatar" },
                  { key: "centered", label: "Centered" },
                  { key: "right_avatar", label: "Right Avatar" },
                  { key: "pure_banner", label: "Pure Banner (GIF/PNG)" },
                ] as const
              ).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyLayoutStarter(p.key)}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-white/25 hover:bg-white/10"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid grid-cols-3 gap-1.5">
              {(["solid", "gradient", "asset"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() =>
                    updateCard({ ...card, background: { ...card.background, type: t } })
                  }
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium capitalize ${
                    card.background.type === t
                      ? "border-white bg-white text-zinc-950"
                      : "border-white/[0.08] bg-[#0d0e12] text-zinc-300"
                  }`}
                >
                  {t === "asset" ? "PNG / GIF" : t}
                </button>
              ))}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10">
              <Upload className="h-3.5 w-3.5" />
              {uploadingBg ? "Uploading..." : "Upload PNG/GIF"}
              <input
                type="file"
                accept="image/png,image/gif,image/webp,image/jpeg"
                className="hidden"
                disabled={uploadingBg}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleInlineBgUpload(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          {card.background.type === "solid" && (
            <ColorPickerField
              label="Background Color"
              value={card.background.color}
              swatches={swatches}
              onChange={(color) =>
                updateCard({ ...card, background: { ...card.background, color } })
              }
            />
          )}

          {card.background.type === "gradient" && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <ColorPickerField
                label="Gradient Start"
                value={card.background.gradientStart}
                swatches={swatches}
                onChange={(gradientStart) =>
                  updateCard({ ...card, background: { ...card.background, gradientStart } })
                }
              />
              <ColorPickerField
                label="Gradient End"
                value={card.background.gradientEnd}
                swatches={swatches}
                onChange={(gradientEnd) =>
                  updateCard({ ...card, background: { ...card.background, gradientEnd } })
                }
              />
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] text-zinc-400">
                  Angle ({card.background.gradientAngle}°)
                </span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={card.background.gradientAngle}
                  onChange={(e) =>
                    updateCard({
                      ...card,
                      background: { ...card.background, gradientAngle: Number(e.target.value) },
                    })
                  }
                  className="mt-2"
                />
              </label>
            </div>
          )}

          {card.background.type === "asset" && (
            <div className="space-y-2">
              <select
                value={card.background.assetId ?? ""}
                onChange={(e) =>
                  updateCard({
                    ...card,
                    background: { ...card.background, assetId: e.target.value || undefined },
                  })
                }
                className="w-full rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white outline-none"
              >
                <option value="">-- Choose uploaded PNG or GIF --</option>
                {imageAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.isAnimated ? "Animated GIF" : a.mimeType})
                  </option>
                ))}
              </select>

              {selectedBgAsset?.isAnimated && (
                <div
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                    isPureAnimatedGif
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isPureAnimatedGif
                      ? "Animated GIF Active — outputs full animated GIF directly to Discord!"
                      : "GIF background detected: overlays enabled → renders crisp PNG frame to keep VPS CPU light."}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-3 md:grid-cols-5">
            <ColorPickerField
              label="Overlay Tint"
              compact
              value={card.background.overlayColor}
              swatches={swatches}
              onChange={(overlayColor) =>
                updateCard({ ...card, background: { ...card.background, overlayColor } })
              }
            />
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] text-zinc-400">
                Opacity ({Math.round(card.background.overlayOpacity * 100)}%)
              </span>
              <input
                type="range"
                min={0}
                max={0.9}
                step={0.05}
                value={card.background.overlayOpacity}
                onChange={(e) =>
                  updateCard({
                    ...card,
                    background: { ...card.background, overlayOpacity: Number(e.target.value) },
                  })
                }
                className="mt-2"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-zinc-400">Width</span>
              <input
                type="number"
                value={card.width}
                onChange={(e) => updateCard({ ...card, width: Number(e.target.value) || 1000 })}
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-zinc-400">Height</span>
              <input
                type="number"
                value={card.height}
                onChange={(e) => updateCard({ ...card, height: Number(e.target.value) || 320 })}
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-zinc-400">Radius</span>
              <input
                type="number"
                value={card.borderRadius}
                onChange={(e) =>
                  updateCard({ ...card, borderRadius: Number(e.target.value) || 0 })
                }
                className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
              />
            </label>
          </div>
        </section>
      )}

      {/* Inspector Tab 1.5: Overlays & Frosted Glass Box */}
      {inspectorTab === "overlays" && (
        <section className="studio-card space-y-5 rounded-2xl p-5">
          {/* Frosted Glass Box */}
          <div className="space-y-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
              <input
                type="checkbox"
                checked={Boolean(card.glassBox?.enabled)}
                onChange={(e) => {
                  const base = card.glassBox ?? {
                    enabled: false,
                    x: 245,
                    y: 62,
                    width: 700,
                    height: 196,
                    borderRadius: 20,
                    color: "#0B0C10",
                    opacity: 0.55,
                    borderColor: "#FFFFFF",
                    borderOpacity: 0.14,
                  };
                  updateCard({ ...card, glassBox: { ...base, enabled: e.target.checked } });
                }}
              />
              Enable Frosted Glass Box (keeps text crisp over busy PNG/GIF backgrounds)
            </label>

            {card.glassBox?.enabled && (
              <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Width</span>
                  <input
                    type="number"
                    value={card.glassBox.width}
                    onChange={(e) =>
                      updateCard({
                        ...card,
                        glassBox: { ...card.glassBox!, width: Number(e.target.value) || 400 },
                      })
                    }
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Height</span>
                  <input
                    type="number"
                    value={card.glassBox.height}
                    onChange={(e) =>
                      updateCard({
                        ...card,
                        glassBox: { ...card.glassBox!, height: Number(e.target.value) || 180 },
                      })
                    }
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Radius</span>
                  <input
                    type="number"
                    value={card.glassBox.borderRadius}
                    onChange={(e) =>
                      updateCard({
                        ...card,
                        glassBox: { ...card.glassBox!, borderRadius: Number(e.target.value) || 0 },
                      })
                    }
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                  />
                </label>
                <ColorPickerField
                  label="Box Color"
                  compact
                  value={card.glassBox.color}
                  swatches={swatches}
                  onChange={(color) =>
                    updateCard({ ...card, glassBox: { ...card.glassBox!, color } })
                  }
                />
                <ColorPickerField
                  label="Border"
                  compact
                  value={card.glassBox.borderColor}
                  swatches={swatches}
                  onChange={(borderColor) =>
                    updateCard({ ...card, glassBox: { ...card.glassBox!, borderColor } })
                  }
                />
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">
                    Opacity ({Math.round(card.glassBox.opacity * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={0.9}
                    step={0.05}
                    value={card.glassBox.opacity}
                    onChange={(e) =>
                      updateCard({
                        ...card,
                        glassBox: { ...card.glassBox!, opacity: Number(e.target.value) },
                      })
                    }
                    className="mt-2"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Custom Image / Logo / Watermark Overlays */}
          <div className="space-y-3 border-t border-white/[0.06] pt-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold text-white">Custom Image / Logo / Watermark Layers</h3>
                <p className="text-[11px] text-zinc-400">
                  Add any uploaded PNG/WebP logo, frame, or sticker and drag its handle directly on the canvas.
                </p>
              </div>
              <button
                type="button"
                disabled={imageAssets.length === 0}
                onClick={() =>
                  updateCard({
                    ...card,
                    imageLayers: [
                      ...(card.imageLayers ?? []),
                      {
                        id: `img-${Date.now().toString().slice(-5)}`,
                        assetId: imageAssets[0].id,
                        x: Math.round(card.width * 0.88),
                        y: Math.round(card.height * 0.78),
                        width: 96,
                        height: 96,
                        opacity: 0.9,
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> Add Overlay
              </button>
            </div>

            {(card.imageLayers ?? []).length === 0 ? (
              <p className="text-xs text-zinc-500">
                {imageAssets.length === 0
                  ? "Upload a PNG logo or sticker in Assets first to add overlay layers."
                  : "No image overlays yet."}
              </p>
            ) : (
              <div className="space-y-2">
                {(card.imageLayers ?? []).map((layer, idx) => (
                  <div
                    key={layer.id}
                    className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/[0.07] bg-[#0d0e12] p-3 md:grid-cols-6"
                  >
                    <label className="col-span-2 flex flex-col gap-1">
                      <span className="text-[11px] text-zinc-400">Img{idx + 1} Asset</span>
                      <select
                        value={layer.assetId}
                        onChange={(e) => {
                          const next = [...(card.imageLayers ?? [])];
                          next[idx] = { ...layer, assetId: e.target.value };
                          updateCard({ ...card, imageLayers: next });
                        }}
                        className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                      >
                        {imageAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-zinc-400">Width</span>
                      <input
                        type="number"
                        value={layer.width}
                        onChange={(e) => {
                          const next = [...(card.imageLayers ?? [])];
                          next[idx] = { ...layer, width: Number(e.target.value) || 64 };
                          updateCard({ ...card, imageLayers: next });
                        }}
                        className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-xs text-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-zinc-400">Height</span>
                      <input
                        type="number"
                        value={layer.height}
                        onChange={(e) => {
                          const next = [...(card.imageLayers ?? [])];
                          next[idx] = { ...layer, height: Number(e.target.value) || 64 };
                          updateCard({ ...card, imageLayers: next });
                        }}
                        className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-xs text-white"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-zinc-400">
                        Opacity ({Math.round(layer.opacity * 100)}%)
                      </span>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={layer.opacity}
                        onChange={(e) => {
                          const next = [...(card.imageLayers ?? [])];
                          next[idx] = { ...layer, opacity: Number(e.target.value) };
                          updateCard({ ...card, imageLayers: next });
                        }}
                        className="mt-2"
                      />
                    </label>
                    <div className="flex items-end justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          updateCard({
                            ...card,
                            imageLayers: (card.imageLayers ?? []).filter((l) => l.id !== layer.id),
                          })
                        }
                        className="rounded-lg border border-white/[0.08] p-2 text-zinc-400 hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Inspector Tab 2: Avatar */}
      {inspectorTab === "avatar" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
              <input
                type="checkbox"
                checked={card.avatar.enabled}
                onChange={(e) =>
                  updateCard({ ...card, avatar: { ...card.avatar, enabled: e.target.checked } })
                }
              />
              Enable Member Avatar Layer
            </label>

            {card.avatar.enabled && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateCard({
                      ...card,
                      avatar: { ...card.avatar, x: Math.round(card.width / 2) },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10"
                >
                  <AlignCenterHorizontal className="h-3 w-3" /> Center X
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateCard({
                      ...card,
                      avatar: { ...card.avatar, y: Math.round(card.height / 2) },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10"
                >
                  <AlignCenterVertical className="h-3 w-3" /> Center Y
                </button>
              </div>
            )}
          </div>

          {card.avatar.enabled && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: "circle", label: "Circle (Round)" },
                    { value: "rounded", label: "Rounded Square" },
                    { value: "square", label: "Square" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      updateCard({ ...card, avatar: { ...card.avatar, shape: opt.value } })
                    }
                    className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                      card.avatar.shape === opt.value
                        ? "border-white bg-white text-zinc-950"
                        : "border-white/[0.08] bg-[#0d0e12] text-zinc-300 hover:border-white/20"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">X</span>
                  <input
                    type="number"
                    value={card.avatar.x}
                    onChange={(e) =>
                      updateCard({ ...card, avatar: { ...card.avatar, x: Number(e.target.value) } })
                    }
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Y</span>
                  <input
                    type="number"
                    value={card.avatar.y}
                    onChange={(e) =>
                      updateCard({ ...card, avatar: { ...card.avatar, y: Number(e.target.value) } })
                    }
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Size (px)</span>
                  <input
                    type="number"
                    value={card.avatar.size}
                    onChange={(e) =>
                      updateCard({
                        ...card,
                        avatar: { ...card.avatar, size: Number(e.target.value) },
                      })
                    }
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                  />
                </label>
                <ColorPickerField
                  label="Ring / Glow"
                  compact
                  value={card.avatar.ringColor}
                  swatches={swatches}
                  onChange={(ringColor) =>
                    updateCard({ ...card, avatar: { ...card.avatar, ringColor } })
                  }
                />
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Ring Width</span>
                  <input
                    type="number"
                    value={card.avatar.ringWidth}
                    onChange={(e) =>
                      updateCard({
                        ...card,
                        avatar: { ...card.avatar, ringWidth: Number(e.target.value) },
                      })
                    }
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Glow Blur</span>
                  <input
                    type="number"
                    value={card.avatar.glowBlur}
                    onChange={(e) =>
                      updateCard({
                        ...card,
                        avatar: { ...card.avatar, glowBlur: Number(e.target.value) },
                      })
                    }
                    className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                  />
                </label>
              </div>
            </>
          )}
        </section>
      )}

      {/* Inspector Tab 3: Badge Pill */}
      {inspectorTab === "badge" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-white">
            <input
              type="checkbox"
              checked={card.badge.enabled}
              onChange={(e) =>
                updateCard({ ...card, badge: { ...card.badge, enabled: e.target.checked } })
              }
            />
            Enable Corner Badge Pill
          </label>

          {card.badge.enabled && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className="col-span-2 flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">
                  Badge Text (supports {"{member_count}"}, {"{case_id}"})
                </span>
                <input
                  type="text"
                  value={card.badge.text}
                  onChange={(e) =>
                    updateCard({ ...card, badge: { ...card.badge, text: e.target.value } })
                  }
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">X</span>
                <input
                  type="number"
                  value={card.badge.x}
                  onChange={(e) =>
                    updateCard({ ...card, badge: { ...card.badge, x: Number(e.target.value) } })
                  }
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-2 text-xs text-white"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">Y</span>
                <input
                  type="number"
                  value={card.badge.y}
                  onChange={(e) =>
                    updateCard({ ...card, badge: { ...card.badge, y: Number(e.target.value) } })
                  }
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-2 text-xs text-white"
                />
              </label>
              <ColorPickerField
                label="Background"
                value={card.badge.bgColor}
                swatches={swatches}
                onChange={(bgColor) => updateCard({ ...card, badge: { ...card.badge, bgColor } })}
              />
              <ColorPickerField
                label="Border"
                value={card.badge.borderColor}
                swatches={swatches}
                onChange={(borderColor) =>
                  updateCard({ ...card, badge: { ...card.badge, borderColor } })
                }
              />
              <ColorPickerField
                label="Dot Color"
                value={card.badge.dotColor}
                swatches={swatches}
                onChange={(dotColor) => updateCard({ ...card, badge: { ...card.badge, dotColor } })}
              />
              <ColorPickerField
                label="Text Color"
                value={card.badge.textColor}
                swatches={swatches}
                onChange={(textColor) =>
                  updateCard({ ...card, badge: { ...card.badge, textColor } })
                }
              />
            </div>
          )}
        </section>
      )}

      {/* Inspector Tab 4: Text Layers */}
      {inspectorTab === "text" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-zinc-400">
              Variables: <code>{"{display_name}"}</code>, <code>{"{username}"}</code>,{" "}
              <code>{"{server_name}"}</code>, <code>{"{member_count}"}</code>
            </p>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10">
                <Upload className="h-3.5 w-3.5" />
                {uploadingFont ? "Uploading..." : "Upload Font"}
                <input
                  type="file"
                  accept=".ttf,.otf"
                  className="hidden"
                  disabled={uploadingFont}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleInlineFontUpload(f);
                    e.target.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                onClick={addTextLayer}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
              >
                <Plus className="h-3.5 w-3.5" /> Add Text
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {card.textLayers.map((layer, idx) => (
              <div
                key={layer.id}
                className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/[0.07] bg-[#0d0e12] p-3 md:grid-cols-8"
              >
                <label className="col-span-2 flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">T{idx + 1} Text & Font</span>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={layer.text}
                      onChange={(e) => {
                        const next = [...card.textLayers];
                        next[idx] = { ...layer, text: e.target.value };
                        updateCard({ ...card, textLayers: next });
                      }}
                      className="flex-1 rounded-lg border border-white/[0.08] bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                    />
                    <select
                      value={layer.fontFamily}
                      onChange={(e) => {
                        const next = [...card.textLayers];
                        next[idx] = { ...layer, fontFamily: e.target.value };
                        updateCard({ ...card, textLayers: next });
                      }}
                      className="w-28 rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-xs text-zinc-200"
                    >
                      <option value="sans-serif">Sans</option>
                      <option value="serif">Serif</option>
                      <option value="monospace">Mono</option>
                      <option value="Georgia">Georgia</option>
                      <option value="Verdana">Verdana</option>
                      <option value="Impact">Impact</option>
                      {fontAssets.map((f) => (
                        <option key={f.id} value={f.name}>
                          ★ {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">X / Y</span>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      value={layer.x}
                      onChange={(e) => {
                        const next = [...card.textLayers];
                        next[idx] = { ...layer, x: Number(e.target.value) };
                        updateCard({ ...card, textLayers: next });
                      }}
                      className="w-1/2 rounded-lg border border-white/[0.08] bg-zinc-900 px-1.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="number"
                      value={layer.y}
                      onChange={(e) => {
                        const next = [...card.textLayers];
                        next[idx] = { ...layer, y: Number(e.target.value) };
                        updateCard({ ...card, textLayers: next });
                      }}
                      className="w-1/2 rounded-lg border border-white/[0.08] bg-zinc-900 px-1.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Size / Track</span>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      value={layer.fontSize}
                      onChange={(e) => {
                        const next = [...card.textLayers];
                        next[idx] = { ...layer, fontSize: Number(e.target.value) };
                        updateCard({ ...card, textLayers: next });
                      }}
                      className="w-1/2 rounded-lg border border-white/[0.08] bg-zinc-900 px-1.5 py-1.5 text-xs text-white"
                    />
                    <input
                      type="number"
                      value={layer.letterSpacing}
                      onChange={(e) => {
                        const next = [...card.textLayers];
                        next[idx] = { ...layer, letterSpacing: Number(e.target.value) };
                        updateCard({ ...card, textLayers: next });
                      }}
                      className="w-1/2 rounded-lg border border-white/[0.08] bg-zinc-900 px-1.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Align</span>
                  <select
                    value={layer.align}
                    onChange={(e) => {
                      const next = [...card.textLayers];
                      next[idx] = { ...layer, align: e.target.value as any };
                      updateCard({ ...card, textLayers: next });
                    }}
                    className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-zinc-400">Weight</span>
                  <select
                    value={layer.fontWeight}
                    onChange={(e) => {
                      const next = [...card.textLayers];
                      next[idx] = { ...layer, fontWeight: e.target.value as any };
                      updateCard({ ...card, textLayers: next });
                    }}
                    className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-xs text-white"
                  >
                    <option value="400">Regular</option>
                    <option value="600">SemiBold</option>
                    <option value="700">Bold</option>
                    <option value="800">ExtraBold</option>
                  </select>
                </label>

                <ColorPickerField
                  label="Color"
                  compact
                  value={layer.color}
                  swatches={swatches}
                  onChange={(color) => {
                    const next = [...card.textLayers];
                    next[idx] = { ...layer, color };
                    updateCard({ ...card, textLayers: next });
                  }}
                />

                <div className="flex items-end justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      updateCard({
                        ...card,
                        textLayers: card.textLayers.filter((l) => l.id !== layer.id),
                      })
                    }
                    className="rounded-lg border border-white/[0.08] p-2 text-zinc-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
