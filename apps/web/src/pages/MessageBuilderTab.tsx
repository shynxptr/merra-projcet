import { useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  Send,
  ArrowUp,
  ArrowDown,
  Copy,
  SlidersHorizontal,
  Blocks,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import {
  ALL_EMOJI_SLOTS,
  SAMPLE_VARIABLES,
  createNeutralWelcomeTemplate,
  type GuildConfig,
  type MessageBlock,
  type MessageTemplate,
  type UploadedAsset,
} from "@merra/shared";
import { api, type DiscordMeta } from "../lib/api.js";
import { ColorPickerField } from "../components/ColorPickerField.js";
import { DiscordPreview } from "../components/DiscordPreview.js";
import { SubTabs } from "../components/SubTabs.js";

interface MessageBuilderTabProps {
  guildId: string;
  config: GuildConfig;
  assets: UploadedAsset[];
  discordMeta: DiscordMeta;
  onChange: (next: GuildConfig) => void;
  onNotify: (msg: string) => void;
}

type BuilderSubTab = "blocks" | "settings" | "sync";

const VARIABLE_CHIPS = Object.keys(SAMPLE_VARIABLES).slice(0, 10);

export function MessageBuilderTab({
  guildId,
  config,
  assets,
  discordMeta,
  onChange,
  onNotify,
}: MessageBuilderTabProps) {
  const templateIds = Object.keys(config.templates);
  const [selectedId, setSelectedId] = useState<string>(templateIds[0] || "welcome.join");
  const [tplSearch, setTplSearch] = useState("");
  const [subTab, setSubTab] = useState<BuilderSubTab>("blocks");
  const [targetChannelId, setTargetChannelId] = useState<string>("");
  const [forumTitle, setForumTitle] = useState<string>("");
  const [forumTags, setForumTags] = useState<string[]>([]);
  const [usePersona, setUsePersona] = useState(false);
  const [personaName, setPersonaName] = useState("");
  const [personaAvatarId, setPersonaAvatarId] = useState("");
  const [tsInput, setTsInput] = useState(() => new Date().toISOString().slice(0, 16));
  const [tsStyle, setTsStyle] = useState<"R" | "F" | "f" | "t" | "D">("R");
  const [cardPreviewUrl, setCardPreviewUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const selectedChannel = discordMeta.channels.find((c) => c.id === targetChannelId);
  const isForumChannel = selectedChannel?.type === 15;
  const imageAssets = assets.filter((a) => a.kind !== "font");

  const getTemplateUsages = (tid: string): string[] => {
    const badges: string[] = [];
    if (tid === "welcome.join" || tid === "welcome.leave") badges.push("Welcome");
    if (config.panels[tid]) badges.push("Mounted");
    if ((config.responders ?? []).some((r) => r.templateId === tid)) badges.push("Responder");
    if ((config.scheduledPosts ?? []).some((s) => s.templateId === tid)) badges.push("Schedule");
    if ((config.webhooks ?? []).some((w) => w.templateId === tid)) badges.push("Webhook");
    return badges;
  };

  const template: MessageTemplate =
    config.templates[selectedId] ?? createNeutralWelcomeTemplate();

  const swatches = [
    { label: "Primary", hex: config.brand.primaryColor },
    { label: "Secondary", hex: config.brand.secondaryColor },
    { label: "Danger", hex: config.brand.dangerColor },
    { label: "Surface", hex: config.brand.surfaceColor },
  ];

  const updateTemplate = (next: MessageTemplate) => {
    onChange({
      ...config,
      templates: {
        ...config.templates,
        [next.id]: next,
      },
    });
  };

  const bannerBlock = template.blocks.find((b) => b.type === "banner");
  const linkedCard =
    bannerBlock?.type === "banner" && bannerBlock.source === "canvas_card" && bannerBlock.cardId
      ? config.cards[bannerBlock.cardId]
      : null;

  useEffect(() => {
    if (!linkedCard) {
      setCardPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    let active = true;
    void api.renderCardPreview(guildId, linkedCard).then((url) => {
      if (active) {
        setCardPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      } else {
        URL.revokeObjectURL(url);
      }
    });
    return () => {
      active = false;
    };
  }, [guildId, linkedCard ? JSON.stringify(linkedCard) : ""]);

  const addBlock = (type: MessageBlock["type"]) => {
    const id = `blk-${Date.now().toString().slice(-5)}`;
    let block: MessageBlock;
    switch (type) {
      case "banner":
        block = { id, type: "banner", source: "canvas_card", cardId: Object.keys(config.cards)[0] };
        break;
      case "eyebrow":
        block = { id, type: "eyebrow", content: "{server_name} · Section" };
        break;
      case "heading":
        block = { id, type: "heading", level: 2, content: "Heading Title" };
        break;
      case "quote":
        block = { id, type: "quote", content: "Highlighted quote or note." };
        break;
      case "separator":
        block = { id, type: "separator", divider: true, spacing: "small" };
        break;
      case "buttons":
        block = {
          id,
          type: "buttons",
          items: [{ id: `btn-${id}`, label: "Open Link", style: "link", url: "https://discord.com" }],
        };
        break;
      case "select":
        block = {
          id,
          type: "select",
          customId: `merra:select:${id}`,
          placeholder: "Choose an option...",
          minValues: 1,
          maxValues: 1,
          options: [{ label: "Option 1", value: "opt_1", description: "Description here" }],
        };
        break;
      case "footer":
        block = { id, type: "footer", content: "{server_name} · {date}" };
        break;
      default:
        block = { id, type: "text", content: "Write your custom text here with {user}." };
    }
    updateTemplate({ ...template, blocks: [...template.blocks, block] });
  };

  const moveBlock = (index: number, dir: -1 | 1) => {
    const next = [...template.blocks];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    updateTemplate({ ...template, blocks: next });
  };

  const createNewTemplate = () => {
    const id = `custom.panel_${Date.now().toString().slice(-4)}`;
    const fresh: MessageTemplate = {
      ...createNeutralWelcomeTemplate(),
      id,
      moduleId: "custom",
      name: `Custom Panel (${id.slice(-4)})`,
    };
    updateTemplate(fresh);
    setSelectedId(id);
  };

  const duplicateTemplate = () => {
    const id = `${template.moduleId}.copy_${Date.now().toString().slice(-4)}`;
    const copy: MessageTemplate = {
      ...structuredClone(template),
      id,
      name: `${template.name} (Copy)`,
    };
    updateTemplate(copy);
    setSelectedId(id);
  };

  const deleteTemplate = () => {
    if (Object.keys(config.templates).length <= 1) return;
    const nextTemplates = { ...config.templates };
    delete nextTemplates[template.id];
    const remaining = Object.keys(nextTemplates);
    onChange({ ...config, templates: nextTemplates });
    setSelectedId(remaining[0]);
  };

  const handleSendToDiscord = async (inPlace: boolean, sendToDm = false) => {
    const mounted = config.panels[template.id];
    const channelId = inPlace && mounted ? mounted.channelId : targetChannelId;
    if (!sendToDm && !channelId) {
      onNotify("Select a Discord channel first.");
      return;
    }
    setSending(true);
    try {
      await api.saveConfig(guildId, config);
      const res = await api.sendTemplatePanel(guildId, template.id, {
        channelId: sendToDm ? undefined : channelId,
        sendToDm,
        editMessageId: inPlace ? mounted?.messageId : undefined,
        ...(isForumChannel && !inPlace && !sendToDm
          ? { threadName: forumTitle.trim() || template.name, appliedTags: forumTags }
          : {}),
        ...(usePersona && personaName.trim() && !inPlace && !sendToDm
          ? {
              webhookPersona: {
                name: personaName.trim(),
                avatarAssetId: personaAvatarId || undefined,
              },
            }
          : {}),
      });
      onNotify(
        sendToDm
          ? "Sent private DM preview to your Discord!"
          : `Synced panel to #${res.channelId} (msg ${res.messageId})`
      );
    } catch (err) {
      onNotify((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* Left: Compact Tabbed Editor */}
      <div className="space-y-4 xl:col-span-7">
        {/* Template Selector Bar + Search + Usage Badges */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Filter templates..."
                value={tplSearch}
                onChange={(e) => setTplSearch(e.target.value)}
                className="w-32 rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-2 text-xs text-zinc-200 outline-none focus:border-white/25"
              />
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="rounded-xl border border-white/[0.08] bg-[#111217] px-3 py-2 text-xs font-medium text-white outline-none"
              >
                {Object.values(config.templates)
                  .filter(
                    (t) =>
                      !tplSearch.trim() ||
                      t.name.toLowerCase().includes(tplSearch.toLowerCase()) ||
                      t.id.toLowerCase().includes(tplSearch.toLowerCase())
                  )
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.id})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={createNewTemplate}
                className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.05] px-2.5 py-2 text-xs font-medium text-white hover:bg-white/10"
              >
                <Plus className="h-3.5 w-3.5" /> New
              </button>
              <button
                type="button"
                onClick={duplicateTemplate}
                className="rounded-xl border border-white/[0.08] bg-[#111217] p-2 text-zinc-300 hover:bg-white/10"
                title="Duplicate template"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
              {Object.keys(config.templates).length > 1 && (
                <button
                  type="button"
                  onClick={deleteTemplate}
                  className="rounded-xl border border-white/[0.08] bg-[#111217] p-2 text-zinc-400 hover:text-rose-400"
                  title="Delete template"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {getTemplateUsages(template.id).length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-zinc-500">Used in:</span>
              {getTemplateUsages(template.id).map((u) => (
                <span
                  key={u}
                  className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
                >
                  {u}
                </span>
              ))}
            </div>
          )}
        </div>

        <SubTabs
          active={subTab}
          onChange={setSubTab}
          items={[
            {
              key: "blocks",
              label: "Blocks",
              badge: template.blocks.length,
              icon: <Blocks className="h-3.5 w-3.5" />,
            },
            {
              key: "settings",
              label: "Style & Variables",
              icon: <SlidersHorizontal className="h-3.5 w-3.5" />,
            },
            {
              key: "sync",
              label: "Send & Sync",
              badge: config.panels[template.id] ? "LIVE" : undefined,
              icon: <Send className="h-3.5 w-3.5" />,
            },
          ]}
        />

        {/* Tab 1: Style & Variables */}
        {subTab === "settings" && (
          <div className="studio-card space-y-4 rounded-2xl p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Template Name</span>
                <input
                  type="text"
                  value={template.name}
                  onChange={(e) => updateTemplate({ ...template, name: e.target.value })}
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-zinc-400">Render Mode</span>
                <select
                  value={template.mode}
                  onChange={(e) =>
                    updateTemplate({
                      ...template,
                      mode: e.target.value as MessageTemplate["mode"],
                    })
                  }
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white"
                >
                  <option value="components_v2">Components V2 (Modern Container)</option>
                  <option value="embed">Classic Embed</option>
                </select>
              </label>
            </div>

            <ColorPickerField
              label="Container / Embed Accent Color"
              value={template.accentColor}
              swatches={swatches}
              onChange={(accentColor) => updateTemplate({ ...template, accentColor })}
            />

            <div className="space-y-3 border-t border-white/[0.06] pt-3">
              <div>
                <p className="mb-2 text-[11px] font-medium text-zinc-400">
                  Dynamic & Custom Variables (click to copy · supports{" "}
                  <code>{"{random:A|B|C}"}</code>)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[...VARIABLE_CHIPS, ...Object.keys(config.customVariables ?? {})].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(`{${k}}`);
                        onNotify(`Copied {${k}}`);
                      }}
                      className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2 py-1 font-mono text-[11px] text-zinc-300 hover:border-white/25 hover:text-white"
                    >
                      {`{${k}}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick #channel & @role Mention Inserter */}
              <div className="grid grid-cols-1 gap-2 border-t border-white/[0.06] pt-3 sm:grid-cols-2">
                <select
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    void navigator.clipboard.writeText(`<#${e.target.value}>`);
                    onNotify(`Copied <#${e.target.value}>`);
                  }}
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-zinc-300"
                >
                  <option value="">Copy #channel mention...</option>
                  {discordMeta.channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      # {ch.name}
                    </option>
                  ))}
                </select>
                <select
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    void navigator.clipboard.writeText(`<@&${e.target.value}>`);
                    onNotify(`Copied <@&${e.target.value}>`);
                  }}
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-zinc-300"
                >
                  <option value="">Copy @role mention...</option>
                  {discordMeta.roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      @ {r.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Discord Timestamp Generator */}
              <div className="grid grid-cols-1 gap-2 border-t border-white/[0.06] pt-3 sm:grid-cols-12">
                <input
                  type="datetime-local"
                  value={tsInput}
                  onChange={(e) => setTsInput(e.target.value)}
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white sm:col-span-5"
                />
                <select
                  value={tsStyle}
                  onChange={(e) => setTsStyle(e.target.value as any)}
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-2 py-1.5 text-xs text-zinc-200 sm:col-span-4"
                >
                  <option value="R">Relative (in 3 hours)</option>
                  <option value="F">Full Date & Time</option>
                  <option value="f">Short Date & Time</option>
                  <option value="D">Long Date</option>
                  <option value="t">Short Time</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const unix = Math.floor(new Date(tsInput).getTime() / 1000);
                    if (Number.isNaN(unix)) return;
                    const tag = `<t:${unix}:${tsStyle}>`;
                    void navigator.clipboard.writeText(tag);
                    onNotify(`Copied ${tag}`);
                  }}
                  className="rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200 sm:col-span-3"
                >
                  Copy &lt;t:...&gt;
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Blocks */}
        {subTab === "blocks" && (
          <div className="space-y-3">
            {/* Compact Add Block Bar */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-2.5">
              {(
                [
                  "banner",
                  "eyebrow",
                  "heading",
                  "text",
                  "quote",
                  "separator",
                  "buttons",
                  "select",
                  "footer",
                ] as const
              ).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => addBlock(t)}
                  className="rounded-lg border border-white/[0.08] bg-[#111217] px-2.5 py-1 text-[11px] font-medium capitalize text-zinc-300 hover:border-white/25 hover:text-white"
                >
                  + {t}
                </button>
              ))}
            </div>

            {template.blocks.map((block, idx) => (
              <div
                key={block.id}
                className="studio-card rounded-xl p-3.5 transition hover:border-white/15"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                    {block.type}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveBlock(idx, -1)}
                      className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveBlock(idx, 1)}
                      className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateTemplate({
                          ...template,
                          blocks: template.blocks.filter((b) => b.id !== block.id),
                        })
                      }
                      className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {block.type === "banner" && (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={block.source}
                      onChange={(e) => {
                        const next = [...template.blocks];
                        next[idx] = {
                          ...block,
                          source: e.target.value as "canvas_card" | "asset" | "url",
                        };
                        updateTemplate({ ...template, blocks: next });
                      }}
                      className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="canvas_card">Dynamic Canvas Card</option>
                      <option value="asset">Uploaded PNG / GIF Asset</option>
                      <option value="url">Direct Image URL</option>
                    </select>

                    {block.source === "canvas_card" && (
                      <select
                        value={block.cardId ?? ""}
                        onChange={(e) => {
                          const next = [...template.blocks];
                          next[idx] = { ...block, cardId: e.target.value };
                          updateTemplate({ ...template, blocks: next });
                        }}
                        className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                      >
                        {Object.values(config.cards).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    )}

                    {block.source === "asset" && (
                      <select
                        value={block.assetId ?? ""}
                        onChange={(e) => {
                          const next = [...template.blocks];
                          next[idx] = { ...block, assetId: e.target.value };
                          updateTemplate({ ...template, blocks: next });
                        }}
                        className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="">Choose PNG / GIF...</option>
                        {assets
                          .filter((a) => a.kind !== "font")
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({a.isAnimated ? "GIF" : "IMG"})
                            </option>
                          ))}
                      </select>
                    )}

                    {block.source === "url" && (
                      <input
                        type="text"
                        placeholder="https://..."
                        value={block.url ?? ""}
                        onChange={(e) => {
                          const next = [...template.blocks];
                          next[idx] = { ...block, url: e.target.value };
                          updateTemplate({ ...template, blocks: next });
                        }}
                        className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                      />
                    )}
                  </div>
                )}

                {block.type === "heading" && (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <select
                      value={block.level}
                      onChange={(e) => {
                        const next = [...template.blocks];
                        next[idx] = { ...block, level: Number(e.target.value) as 1 | 2 | 3 };
                        updateTemplate({ ...template, blocks: next });
                      }}
                      className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2 py-1.5 text-xs text-white sm:col-span-2"
                    >
                      <option value={1}>H1</option>
                      <option value={2}>H2</option>
                      <option value={3}>H3</option>
                    </select>
                    <select
                      value={block.emojiSlot ?? ""}
                      onChange={(e) => {
                        const next = [...template.blocks];
                        next[idx] = { ...block, emojiSlot: e.target.value || undefined };
                        updateTemplate({ ...template, blocks: next });
                      }}
                      className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2 py-1.5 text-xs text-zinc-300 sm:col-span-4"
                    >
                      <option value="">No Icon Slot</option>
                      {ALL_EMOJI_SLOTS.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.fallback} {s.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={block.content}
                      onChange={(e) => {
                        const next = [...template.blocks];
                        next[idx] = { ...block, content: e.target.value };
                        updateTemplate({ ...template, blocks: next });
                      }}
                      className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-3 py-1.5 text-xs text-white sm:col-span-6"
                    />
                  </div>
                )}

                {(block.type === "eyebrow" ||
                  block.type === "quote" ||
                  block.type === "footer") && (
                  <input
                    type="text"
                    value={block.content}
                    onChange={(e) => {
                      const next = [...template.blocks];
                      next[idx] = { ...block, content: e.target.value };
                      updateTemplate({ ...template, blocks: next });
                    }}
                    className="w-full rounded-lg border border-white/[0.08] bg-[#0d0e12] px-3 py-1.5 text-xs text-white outline-none"
                  />
                )}

                {block.type === "text" && (
                  <textarea
                    rows={2}
                    value={block.content}
                    onChange={(e) => {
                      const next = [...template.blocks];
                      next[idx] = { ...block, content: e.target.value };
                      updateTemplate({ ...template, blocks: next });
                    }}
                    className="w-full rounded-lg border border-white/[0.08] bg-[#0d0e12] px-3 py-1.5 text-xs text-white outline-none"
                  />
                )}

                {block.type === "separator" && (
                  <div className="flex items-center gap-4 text-xs text-zinc-300">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={block.divider}
                        onChange={(e) => {
                          const next = [...template.blocks];
                          next[idx] = { ...block, divider: e.target.checked };
                          updateTemplate({ ...template, blocks: next });
                        }}
                      />
                      Divider Line
                    </label>
                    <select
                      value={block.spacing}
                      onChange={(e) => {
                        const next = [...template.blocks];
                        next[idx] = { ...block, spacing: e.target.value as "small" | "large" };
                        updateTemplate({ ...template, blocks: next });
                      }}
                      className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1 text-xs text-white"
                    >
                      <option value="small">Small Spacing</option>
                      <option value="large">Large Spacing</option>
                    </select>
                  </div>
                )}

                {block.type === "buttons" && (
                  <div className="space-y-2">
                    {block.items.map((btn, bIdx) => (
                      <div key={btn.id} className="grid grid-cols-12 gap-1.5">
                        <input
                          type="text"
                          value={btn.label}
                          placeholder="Label"
                          onChange={(e) => {
                            const next = [...template.blocks];
                            const items = [...block.items];
                            items[bIdx] = { ...btn, label: e.target.value };
                            next[idx] = { ...block, items };
                            updateTemplate({ ...template, blocks: next });
                          }}
                          className="col-span-3 rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2 py-1 text-xs text-white"
                        />
                        <select
                          value={btn.style}
                          onChange={(e) => {
                            const next = [...template.blocks];
                            const items = [...block.items];
                            items[bIdx] = { ...btn, style: e.target.value as any };
                            next[idx] = { ...block, items };
                            updateTemplate({ ...template, blocks: next });
                          }}
                          className="col-span-2 rounded-lg border border-white/[0.08] bg-[#0d0e12] px-1.5 py-1 text-xs text-white"
                        >
                          <option value="link">Link</option>
                          <option value="primary">Primary</option>
                          <option value="secondary">Secondary</option>
                          <option value="success">Success</option>
                          <option value="danger">Danger</option>
                        </select>
                        <select
                          value={btn.emojiSlot ?? ""}
                          onChange={(e) => {
                            const next = [...template.blocks];
                            const items = [...block.items];
                            items[bIdx] = { ...btn, emojiSlot: e.target.value || undefined };
                            next[idx] = { ...block, items };
                            updateTemplate({ ...template, blocks: next });
                          }}
                          className="col-span-3 rounded-lg border border-white/[0.08] bg-[#0d0e12] px-1.5 py-1 text-xs text-zinc-300"
                        >
                          <option value="">No Emoji</option>
                          {ALL_EMOJI_SLOTS.map((s) => (
                            <option key={s.key} value={s.key}>
                              {s.fallback} {s.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={btn.style === "link" ? btn.url ?? "" : btn.customId ?? ""}
                          placeholder={btn.style === "link" ? "https://..." : "custom_id"}
                          onChange={(e) => {
                            const next = [...template.blocks];
                            const items = [...block.items];
                            items[bIdx] =
                              btn.style === "link"
                                ? { ...btn, url: e.target.value }
                                : { ...btn, customId: e.target.value };
                            next[idx] = { ...block, items };
                            updateTemplate({ ...template, blocks: next });
                          }}
                          className="col-span-3 rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2 py-1 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...template.blocks];
                            next[idx] = {
                              ...block,
                              items: block.items.filter((x) => x.id !== btn.id),
                            };
                            updateTemplate({ ...template, blocks: next });
                          }}
                          className="col-span-1 flex items-center justify-center rounded-lg border border-white/[0.08] text-zinc-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                        {btn.style === "link" && discordMeta.channels.length > 0 && (
                          <select
                            value=""
                            onChange={(e) => {
                              if (!e.target.value) return;
                              const next = [...template.blocks];
                              const items = [...block.items];
                              items[bIdx] = {
                                ...btn,
                                url: `https://discord.com/channels/${guildId}/${e.target.value}`,
                              };
                              next[idx] = { ...block, items };
                              updateTemplate({ ...template, blocks: next });
                            }}
                            className="col-span-12 rounded-lg border border-white/[0.06] bg-black/30 px-2 py-1 text-[11px] text-zinc-400"
                          >
                            <option value="">↳ Quick-link this button to a Discord channel...</option>
                            {discordMeta.channels.map((ch) => (
                              <option key={ch.id} value={ch.id}>
                                # {ch.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ))}
                    {block.items.length < 5 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...template.blocks];
                          next[idx] = {
                            ...block,
                            items: [
                              ...block.items,
                              {
                                id: `btn-${Date.now()}`,
                                label: "New Button",
                                style: "secondary",
                                customId: `merra:btn:${Date.now()}`,
                              },
                            ],
                          };
                          updateTemplate({ ...template, blocks: next });
                        }}
                        className="text-xs text-indigo-400 hover:underline"
                      >
                        + Add Button
                      </button>
                    )}
                  </div>
                )}

                {block.type === "select" && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={block.placeholder}
                        onChange={(e) => {
                          const next = [...template.blocks];
                          next[idx] = { ...block, placeholder: e.target.value };
                          updateTemplate({ ...template, blocks: next });
                        }}
                        placeholder="Dropdown placeholder..."
                        className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={block.customId}
                        onChange={(e) => {
                          const next = [...template.blocks];
                          next[idx] = { ...block, customId: e.target.value };
                          updateTemplate({ ...template, blocks: next });
                        }}
                        placeholder="custom_id"
                        className="rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2.5 py-1.5 font-mono text-xs text-zinc-300"
                      />
                    </div>
                    <div className="space-y-1.5">
                      {block.options.map((opt, oIdx) => (
                        <div key={oIdx} className="grid grid-cols-12 gap-1.5">
                          <input
                            type="text"
                            value={opt.label}
                            placeholder="Label"
                            onChange={(e) => {
                              const next = [...template.blocks];
                              const options = [...block.options];
                              options[oIdx] = { ...opt, label: e.target.value };
                              next[idx] = { ...block, options };
                              updateTemplate({ ...template, blocks: next });
                            }}
                            className="col-span-4 rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2 py-1 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={opt.value}
                            placeholder="value"
                            onChange={(e) => {
                              const next = [...template.blocks];
                              const options = [...block.options];
                              options[oIdx] = { ...opt, value: e.target.value };
                              next[idx] = { ...block, options };
                              updateTemplate({ ...template, blocks: next });
                            }}
                            className="col-span-3 rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2 py-1 font-mono text-xs text-zinc-300"
                          />
                          <input
                            type="text"
                            value={opt.description ?? ""}
                            placeholder="Description"
                            onChange={(e) => {
                              const next = [...template.blocks];
                              const options = [...block.options];
                              options[oIdx] = { ...opt, description: e.target.value };
                              next[idx] = { ...block, options };
                              updateTemplate({ ...template, blocks: next });
                            }}
                            className="col-span-4 rounded-lg border border-white/[0.08] bg-[#0d0e12] px-2 py-1 text-xs text-zinc-300"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...template.blocks];
                              next[idx] = {
                                ...block,
                                options: block.options.filter((_, i) => i !== oIdx),
                              };
                              updateTemplate({ ...template, blocks: next });
                            }}
                            className="col-span-1 flex items-center justify-center rounded-lg border border-white/[0.08] text-zinc-400 hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      {block.options.length < 25 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = [...template.blocks];
                            next[idx] = {
                              ...block,
                              options: [
                                ...block.options,
                                {
                                  label: `Option ${block.options.length + 1}`,
                                  value: `opt_${block.options.length + 1}`,
                                  description: "",
                                },
                              ],
                            };
                            updateTemplate({ ...template, blocks: next });
                          }}
                          className="text-xs text-indigo-400 hover:underline"
                        >
                          + Add Dropdown Option
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Tab 3: Send & Sync + Mounted Panels Manager */}
        {subTab === "sync" && (
          <div className="space-y-4">
            <div className="studio-card space-y-4 rounded-2xl p-5">
              <div>
                <h3 className="text-sm font-bold text-white">Send or Live-Sync Panel to Discord</h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Publish this Components V2 / Embed template to a channel, or update the mounted message in-place without reposting.
                </p>
              </div>

              <select
                value={targetChannelId}
                onChange={(e) => {
                  setTargetChannelId(e.target.value);
                  setForumTags([]);
                }}
                className="w-full rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2.5 text-xs text-white"
              >
                <option value="">
                  {discordMeta.live
                    ? "Select a Discord Text or Forum channel..."
                    : "Connect bot token in .env to list channels"}
                </option>
                {discordMeta.channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.type === 15 ? "[Forum] " : "# "}
                    {ch.name}
                  </option>
                ))}
              </select>

              {isForumChannel && (
                <div className="space-y-2.5 rounded-xl border border-indigo-500/25 bg-indigo-500/5 p-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-indigo-200">
                      Forum Thread Title
                    </span>
                    <input
                      type="text"
                      value={forumTitle}
                      onChange={(e) => setForumTitle(e.target.value)}
                      placeholder={template.name}
                      className="rounded-lg border border-white/10 bg-[#0d0e12] px-2.5 py-1.5 text-xs text-white"
                    />
                  </label>

                  {(selectedChannel?.availableTags?.length ?? 0) > 0 && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-indigo-200">
                        Forum Tags (max 5)
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedChannel!.availableTags!.map((tag) => {
                          const active = forumTags.includes(tag.id);
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={() =>
                                setForumTags((prev) =>
                                  prev.includes(tag.id)
                                    ? prev.filter((id) => id !== tag.id)
                                    : prev.length < 5
                                      ? [...prev, tag.id]
                                      : prev
                                )
                              }
                              className={`rounded-lg border px-2 py-0.5 text-[11px] transition ${
                                active
                                  ? "border-indigo-400 bg-indigo-500/25 text-white"
                                  : "border-white/10 bg-[#0d0e12] text-zinc-400"
                              }`}
                            >
                              {tag.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Optional Custom Persona (Channel Webhook Name & Avatar) */}
              {!isForumChannel && (
                <div className="space-y-2 rounded-xl border border-white/[0.06] bg-[#0d0e12]/70 p-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-300">
                    <input
                      type="checkbox"
                      checked={usePersona}
                      onChange={(e) => setUsePersona(e.target.checked)}
                    />
                    Send as Custom Persona (Channel Webhook Name & Avatar)
                  </label>
                  {usePersona && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        placeholder="Persona name (e.g. Merra News)"
                        value={personaName}
                        onChange={(e) => setPersonaName(e.target.value)}
                        className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                      />
                      <select
                        value={personaAvatarId}
                        onChange={(e) => setPersonaAvatarId(e.target.value)}
                        className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200"
                      >
                        <option value="">Default Avatar</option>
                        {imageAssets.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={sending || !discordMeta.live}
                  onClick={() => void handleSendToDiscord(false, false)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-xs font-semibold text-zinc-950 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" /> {isForumChannel ? "Create Forum Post" : "Send New Panel"}
                </button>
                <button
                  type="button"
                  disabled={sending || !discordMeta.live}
                  onClick={() => void handleSendToDiscord(false, true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-500/35 bg-indigo-500/15 px-3 py-2.5 text-xs font-semibold text-indigo-200 disabled:opacity-40"
                >
                  Test to My DM
                </button>
                {config.panels[template.id] && (
                  <button
                    type="button"
                    disabled={sending || !discordMeta.live}
                    onClick={() => void handleSendToDiscord(true, false)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2.5 text-xs font-semibold text-emerald-300"
                  >
                    Edit In-Place
                  </button>
                )}
              </div>
            </div>

            {/* Mounted Panels Manager */}
            <div className="studio-card space-y-3 rounded-2xl p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">
                  Mounted Panels Manager ({Object.keys(config.panels).length})
                </h3>
              </div>

              {Object.keys(config.panels).length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No panels mounted in Discord yet. Send a panel above and it will be tracked here for 1-click live updates.
                </p>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {Object.values(config.panels).map((panel) => {
                    const chName =
                      discordMeta.channels.find((c) => c.id === panel.channelId)?.name ??
                      panel.channelId;
                    const tplName = config.templates[panel.templateId]?.name ?? panel.templateId;
                    return (
                      <div
                        key={panel.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-white">{tplName}</p>
                          <p className="text-[11px] text-zinc-500">
                            #{chName} · Msg <code className="text-zinc-400">{panel.messageId}</code>
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`https://discord.com/channels/${guildId}/${panel.channelId}/${panel.messageId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-300 hover:text-white"
                          >
                            <ExternalLink className="h-3 w-3" /> Jump
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(panel.templateId);
                              setSubTab("blocks");
                            }}
                            className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/10"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={!discordMeta.live || sending}
                            onClick={async () => {
                              setSending(true);
                              try {
                                await api.saveConfig(guildId, config);
                                await api.sendTemplatePanel(guildId, panel.templateId, {
                                  channelId: panel.channelId,
                                  editMessageId: panel.messageId,
                                });
                                onNotify(`Re-synced "${tplName}" in-place!`);
                              } catch (err) {
                                onNotify((err as Error).message);
                              } finally {
                                setSending(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300 disabled:opacity-40"
                          >
                            <RefreshCw className="h-3 w-3" /> Sync
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await api.deleteMountedPanel(guildId, panel.id);
                                onChange(res.config);
                                onNotify(`Removed mounted panel "${tplName}".`);
                              } catch (err) {
                                onNotify((err as Error).message);
                              }
                            }}
                            className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:text-rose-400"
                            title="Delete message & untrack"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: Sticky Live Discord Preview */}
      <div className="xl:col-span-5">
        <div className="sticky top-24">
          <DiscordPreview
            template={template}
            config={config}
            assets={assets}
            cardPreviewUrl={cardPreviewUrl}
          />
        </div>
      </div>
    </div>
  );
}
