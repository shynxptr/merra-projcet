import { useState } from "react";
import { Monitor, Smartphone } from "lucide-react";
import {
  ALL_EMOJI_SLOTS,
  SAMPLE_VARIABLES,
  interpolateTemplate,
  type GuildConfig,
  type MessageTemplate,
  type UploadedAsset,
} from "@merra/shared";

interface DiscordPreviewProps {
  template: MessageTemplate;
  config: GuildConfig;
  assets: UploadedAsset[];
  cardPreviewUrl?: string | null;
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={i} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function resolveEmojiDisplay(
  config: GuildConfig,
  slotKey?: string,
  rawEmoji?: string
): { url?: string; text: string } {
  if (slotKey && config.emojis[slotKey]) {
    const b = config.emojis[slotKey];
    return { url: b.previewUrl, text: b.value };
  }
  if (rawEmoji) return { text: rawEmoji };
  if (slotKey) {
    const def = ALL_EMOJI_SLOTS.find((s) => s.key === slotKey);
    if (def) return { text: def.fallback };
  }
  return { text: "" };
}

export function DiscordPreview({
  template,
  config,
  assets,
  cardPreviewUrl,
}: DiscordPreviewProps) {
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const vars = {
    ...SAMPLE_VARIABLES,
    server_name: config.brand.serverName || "My Server",
  };

  return (
    <div className="studio-dot-grid rounded-2xl border border-white/[0.08] p-5 shadow-2xl">
      <div className="mb-3 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
        <span>Live Discord Preview</span>
        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-white/10 bg-black/40 p-0.5">
            <button
              type="button"
              onClick={() => setViewport("desktop")}
              title="Desktop preview"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] transition ${
                viewport === "desktop" ? "bg-white/15 text-white" : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <Monitor className="h-3 w-3" /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setViewport("mobile")}
              title="Mobile preview (375px)"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] transition ${
                viewport === "mobile" ? "bg-white/15 text-white" : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <Smartphone className="h-3 w-3" /> Mobile
            </button>
          </div>
          <span className="rounded-full border border-white/10 bg-black/40 px-2 py-0.5 font-mono text-[10px] text-zinc-400">
            {template.mode === "components_v2" ? "V2" : "Embed"}
          </span>
        </div>
      </div>

      <div
        className={`mx-auto rounded-2xl border border-white/[0.06] bg-[#1e1f22] p-4 shadow-xl transition-all ${
          viewport === "mobile" ? "max-w-[360px]" : "w-full"
        }`}
      >
      {/* Mock Discord Author Header */}
      <div className="mb-2.5 flex items-center gap-2.5">
        <div
          className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white"
          style={{ backgroundColor: template.accentColor }}
        >
          M
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-semibold text-zinc-100">
            {config.brand.serverName || "Project Merra"}
          </span>
          <span className="rounded bg-[#5865F2] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
            APP
          </span>
          <span className="text-xs text-zinc-500">Today at 10:17 PM</span>
        </div>
      </div>

      {/* Components V2 Container / Embed Card */}
      <div
        className="overflow-hidden rounded-xl border border-white/10 bg-[#232428] p-3.5"
        style={{
          borderLeftWidth: "4px",
          borderLeftColor: template.accentColor,
        }}
      >
        <div className="flex flex-col gap-2.5">
          {template.blocks.map((block) => {
            if (block.type === "banner") {
              let imgSrc: string | null = null;
              if (block.source === "url" && block.url) imgSrc = block.url;
              else if (block.source === "asset" && block.assetId) {
                imgSrc = assets.find((a) => a.id === block.assetId)?.url ?? null;
              } else if (block.source === "canvas_card") {
                imgSrc = cardPreviewUrl ?? null;
              }

              return (
                <div
                  key={block.id}
                  className="overflow-hidden rounded-lg border border-white/10 bg-zinc-900"
                >
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt="Banner preview"
                      className="max-h-56 w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-36 items-center justify-center text-xs text-zinc-500">
                      Banner preview (select an uploaded PNG/GIF or Canvas Card)
                    </div>
                  )}
                </div>
              );
            }

            if (block.type === "eyebrow") {
              return (
                <p key={block.id} className="text-xs text-zinc-400">
                  {interpolateTemplate(block.content, vars)}
                </p>
              );
            }

            if (block.type === "heading") {
              const em = resolveEmojiDisplay(config, block.emojiSlot);
              const sizeClass =
                block.level === 1
                  ? "text-xl font-bold"
                  : block.level === 3
                    ? "text-base font-semibold"
                    : "text-lg font-bold";
              return (
                <h3 key={block.id} className={`flex items-center gap-2 text-white ${sizeClass}`}>
                  {em.url ? (
                    <img src={em.url} alt="" className="h-5 w-5 object-contain" />
                  ) : em.text ? (
                    <span>{em.text}</span>
                  ) : null}
                  <span>{interpolateTemplate(block.content, vars)}</span>
                </h3>
              );
            }

            if (block.type === "text") {
              return (
                <div
                  key={block.id}
                  className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200"
                >
                  {renderInlineMarkdown(interpolateTemplate(block.content, vars))}
                </div>
              );
            }

            if (block.type === "quote") {
              return (
                <blockquote
                  key={block.id}
                  className="border-l-2 border-zinc-600 pl-3 text-sm text-zinc-300"
                >
                  {interpolateTemplate(block.content, vars)}
                </blockquote>
              );
            }

            if (block.type === "separator") {
              return (
                <hr
                  key={block.id}
                  className={`${block.spacing === "large" ? "my-2" : "my-0.5"} ${
                    block.divider ? "border-white/10" : "border-transparent"
                  }`}
                />
              );
            }

            if (block.type === "buttons") {
              return (
                <div key={block.id} className="flex flex-wrap gap-2 pt-0.5">
                  {block.items.map((btn) => {
                    const em = resolveEmojiDisplay(config, btn.emojiSlot, btn.rawEmoji);
                    const styleMap: Record<string, string> = {
                      primary: "bg-[#5865F2] text-white",
                      secondary: "bg-[#383A40] text-zinc-100",
                      success: "bg-[#248046] text-white",
                      danger: "bg-[#DA373C] text-white",
                      link: "bg-[#383A40] text-zinc-100",
                    };
                    return (
                      <span
                        key={btn.id}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${styleMap[btn.style]}`}
                      >
                        {em.url ? (
                          <img src={em.url} alt="" className="h-4 w-4 object-contain" />
                        ) : em.text ? (
                          <span>{em.text}</span>
                        ) : null}
                        {interpolateTemplate(btn.label, vars)}
                        {btn.style === "link" && <span className="opacity-60">↗</span>}
                      </span>
                    );
                  })}
                </div>
              );
            }

            if (block.type === "select") {
              return (
                <div
                  key={block.id}
                  className="flex items-center justify-between rounded-md border border-white/10 bg-[#1e1f22] px-3 py-2 text-xs text-zinc-400"
                >
                  <span>{interpolateTemplate(block.placeholder, vars)}</span>
                  <span>▾</span>
                </div>
              );
            }

            if (block.type === "footer") {
              return (
                <p key={block.id} className="pt-1 text-[11px] text-zinc-500">
                  {interpolateTemplate(block.content, vars)}
                </p>
              );
            }

            return null;
          })}
        </div>
      </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between px-1 text-[11px] text-zinc-500">
        <span>Accent bound live</span>
        <span className="font-mono text-zinc-400">{template.accentColor}</span>
      </div>
    </div>
  );
}
