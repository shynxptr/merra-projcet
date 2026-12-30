import fs from "node:fs";
import path from "node:path";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  EmbedBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextDisplayBuilder,
  type MessageCreateOptions,
} from "discord.js";
import {
  ALL_EMOJI_SLOTS,
  interpolateTemplate,
  type GuildConfig,
  type MessageButton,
  type MessageTemplate,
  type UploadedAsset,
} from "@merra/shared";
import { renderCard } from "./canvas-renderer.js";

export interface BuildMessageOptions {
  template: MessageTemplate;
  config: GuildConfig;
  variables: Record<string, string | number | undefined>;
  avatarUrl?: string;
  uploadsDir: string;
  getAsset: (assetId: string) => UploadedAsset | null;
}

function hexToInt(hex: string): number {
  return Number.parseInt(hex.replace("#", ""), 16);
}

function resolveEmoji(config: GuildConfig, slotKey?: string, rawEmoji?: string): string {
  if (slotKey && config.emojis[slotKey]) {
    return config.emojis[slotKey].value;
  }
  if (rawEmoji) return rawEmoji;
  if (slotKey) {
    const def = ALL_EMOJI_SLOTS.find((s) => s.key === slotKey);
    if (def) return def.fallback;
  }
  return "";
}

function mapButtonStyle(style: MessageButton["style"]): ButtonStyle {
  switch (style) {
    case "primary":
      return ButtonStyle.Primary;
    case "success":
      return ButtonStyle.Success;
    case "danger":
      return ButtonStyle.Danger;
    case "link":
      return ButtonStyle.Link;
    default:
      return ButtonStyle.Secondary;
  }
}

export async function buildMessagePayload(
  opts: BuildMessageOptions
): Promise<MessageCreateOptions> {
  const { template, config, avatarUrl, uploadsDir, getAsset } = opts;
  // Automatically merge user-defined Custom Global Variables with runtime variables
  const variables: Record<string, string | number | undefined> = {
    ...(config.customVariables ?? {}),
    ...opts.variables,
  };
  const files: AttachmentBuilder[] = [];
  const accentInt = hexToInt(template.accentColor);

  const resolveBannerAttachment = async (block: {
    source: "canvas_card" | "asset" | "url";
    cardId?: string;
    assetId?: string;
    url?: string;
  }): Promise<string | null> => {
    if (block.source === "url" && block.url) {
      return block.url;
    }
    if (block.source === "asset" && block.assetId) {
      const asset = getAsset(block.assetId);
      if (asset) {
        const filePath = path.join(uploadsDir, asset.filename);
        if (fs.existsSync(filePath)) {
          const safeName = asset.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
          files.push(new AttachmentBuilder(fs.readFileSync(filePath), { name: safeName }));
          return `attachment://${safeName}`;
        }
      }
      return null;
    }
    if (block.source === "canvas_card" && block.cardId) {
      const design = config.cards[block.cardId];
      if (design) {
        const rendered = await renderCard({
          design,
          variables,
          avatarUrl,
          uploadsDir,
          getAsset,
        });
        files.push(new AttachmentBuilder(rendered.buffer, { name: rendered.filename }));
        return `attachment://${rendered.filename}`;
      }
    }
    return null;
  };

  if (template.mode === "embed") {
    const embed = new EmbedBuilder().setColor(accentInt);
    const descriptionParts: string[] = [];
    const components: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [];

    for (const block of template.blocks) {
      if (block.type === "banner") {
        const imgUrl = await resolveBannerAttachment(block);
        if (imgUrl) embed.setImage(imgUrl);
      } else if (block.type === "eyebrow") {
        embed.setAuthor({ name: interpolateTemplate(block.content, variables) });
      } else if (block.type === "heading") {
        const em = resolveEmoji(config, block.emojiSlot);
        const text = interpolateTemplate(block.content, variables);
        embed.setTitle(em ? `${em} ${text}` : text);
      } else if (block.type === "text") {
        descriptionParts.push(interpolateTemplate(block.content, variables));
      } else if (block.type === "quote") {
        descriptionParts.push(`> ${interpolateTemplate(block.content, variables)}`);
      } else if (block.type === "footer") {
        embed.setFooter({ text: interpolateTemplate(block.content, variables) });
      } else if (block.type === "buttons" && block.items.length > 0) {
        const row = new ActionRowBuilder<ButtonBuilder>();
        for (const btn of block.items) {
          const b = new ButtonBuilder()
            .setLabel(interpolateTemplate(btn.label, variables))
            .setStyle(mapButtonStyle(btn.style));
          if (btn.style === "link" && btn.url) {
            b.setURL(interpolateTemplate(btn.url, variables));
          } else {
            b.setCustomId(btn.customId || `merra:btn:${btn.id}`);
          }
          const em = resolveEmoji(config, btn.emojiSlot, btn.rawEmoji);
          if (em) b.setEmoji(em);
          row.addComponents(b);
        }
        components.push(row);
      } else if (block.type === "select" && block.options.length > 0) {
        const select = new StringSelectMenuBuilder()
          .setCustomId(block.customId)
          .setPlaceholder(interpolateTemplate(block.placeholder, variables))
          .setMinValues(block.minValues)
          .setMaxValues(Math.min(block.maxValues, block.options.length));
        for (const opt of block.options) {
          const o = new StringSelectMenuOptionBuilder()
            .setLabel(interpolateTemplate(opt.label, variables))
            .setValue(opt.value);
          if (opt.description) o.setDescription(interpolateTemplate(opt.description, variables));
          const em = resolveEmoji(config, opt.emojiSlot, opt.rawEmoji);
          if (em) o.setEmoji(em);
          select.addOptions(o);
        }
        components.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select));
      }
    }

    if (descriptionParts.length > 0) {
      embed.setDescription(descriptionParts.join("\n\n"));
    }

    return { embeds: [embed], components, files };
  }

  // Default: Components V2 Container (Delastro-grade sleek unified card)
  const container = new ContainerBuilder().setAccentColor(accentInt);

  for (const block of template.blocks) {
    if (block.type === "banner") {
      const imgUrl = await resolveBannerAttachment(block);
      if (imgUrl) {
        container.addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(imgUrl))
        );
      }
    } else if (block.type === "eyebrow") {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`-# ${interpolateTemplate(block.content, variables)}`)
      );
    } else if (block.type === "heading") {
      const hashes = "#".repeat(block.level);
      const em = resolveEmoji(config, block.emojiSlot);
      const text = interpolateTemplate(block.content, variables);
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`${hashes} ${em ? `${em} ` : ""}${text}`)
      );
    } else if (block.type === "text") {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(interpolateTemplate(block.content, variables))
      );
    } else if (block.type === "quote") {
      const lines = interpolateTemplate(block.content, variables)
        .split("\n")
        .map((l) => `> ${l}`)
        .join("\n");
      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines));
    } else if (block.type === "separator") {
      container.addSeparatorComponents(
        new SeparatorBuilder()
          .setDivider(block.divider)
          .setSpacing(
            block.spacing === "large" ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small
          )
      );
    } else if (block.type === "buttons" && block.items.length > 0) {
      const row = new ActionRowBuilder<ButtonBuilder>();
      for (const btn of block.items) {
        const b = new ButtonBuilder()
          .setLabel(interpolateTemplate(btn.label, variables))
          .setStyle(mapButtonStyle(btn.style));
        if (btn.style === "link" && btn.url) {
          b.setURL(interpolateTemplate(btn.url, variables));
        } else {
          b.setCustomId(btn.customId || `merra:btn:${btn.id}`);
        }
        const em = resolveEmoji(config, btn.emojiSlot, btn.rawEmoji);
        if (em) b.setEmoji(em);
        row.addComponents(b);
      }
      container.addActionRowComponents(row);
    } else if (block.type === "select" && block.options.length > 0) {
      const select = new StringSelectMenuBuilder()
        .setCustomId(block.customId)
        .setPlaceholder(interpolateTemplate(block.placeholder, variables))
        .setMinValues(block.minValues)
        .setMaxValues(Math.min(block.maxValues, block.options.length));
      for (const opt of block.options) {
        const o = new StringSelectMenuOptionBuilder()
          .setLabel(interpolateTemplate(opt.label, variables))
          .setValue(opt.value);
        if (opt.description) o.setDescription(interpolateTemplate(opt.description, variables));
        const em = resolveEmoji(config, opt.emojiSlot, opt.rawEmoji);
        if (em) o.setEmoji(em);
        select.addOptions(o);
      }
      container.addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)
      );
    } else if (block.type === "footer") {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`-# ${interpolateTemplate(block.content, variables)}`)
      );
    }
  }

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
    files,
  };
}
