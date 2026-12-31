import {
  ActionRowBuilder,
  AttachmentBuilder,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  type MessageActionRowComponentBuilder,
} from "discord.js";

export interface V2Field {
  name: string;
  value: string;
  inline?: boolean;
}

export interface V2CardOptions {
  accentColor?: number | string;
  eyebrow?: string;
  title?: string;
  description?: string;
  fields?: V2Field[];
  imageUrl?: string;
  footer?: string;
  components?: Array<ActionRowBuilder<MessageActionRowComponentBuilder>>;
  files?: AttachmentBuilder[];
  ephemeral?: boolean;
}

export function parseAccentColor(color?: number | string, fallback = 0x7c83fd): number {
  if (typeof color === "number" && Number.isFinite(color)) return color;
  if (typeof color === "string") {
    const cleaned = color.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
      return Number.parseInt(cleaned, 16);
    }
  }
  return fallback;
}

/**
 * Builds a sleek, modern Discord Components V2 Container payload.
 * Never emits legacy `embeds` or top-level `content`; all text, fields,
 * media galleries, separators, and interactive rows live inside a unified
 * accent-colored ContainerBuilder with `MessageFlags.IsComponentsV2`.
 */
export function buildV2Card(opts: V2CardOptions): {
  flags: number;
  components: [ContainerBuilder];
  files?: AttachmentBuilder[];
} {
  const container = new ContainerBuilder().setAccentColor(parseAccentColor(opts.accentColor));

  const headerLines: string[] = [];
  if (opts.eyebrow) headerLines.push(`-# ${opts.eyebrow}`);
  if (opts.title) headerLines.push(`## ${opts.title}`);
  if (headerLines.length > 0) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(headerLines.join("\n").slice(0, 3900))
    );
  }

  if (opts.description) {
    if (headerLines.length > 0) {
      container.addSeparatorComponents(
        new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
      );
    }
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(opts.description.slice(0, 3900))
    );
  }

  if (opts.fields && opts.fields.length > 0) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Small)
    );
    const fieldText = opts.fields
      .map((f) => `**${f.name}**\n${f.value}`)
      .join("\n\n")
      .slice(0, 3900);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(fieldText));
  }

  if (opts.imageUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(opts.imageUrl))
    );
  }

  if (opts.components && opts.components.length > 0) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    );
    for (const row of opts.components) {
      container.addActionRowComponents(row);
    }
  }

  if (opts.footer) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`-# ${opts.footer}`.slice(0, 1000))
    );
  }

  const flags = opts.ephemeral
    ? MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
    : MessageFlags.IsComponentsV2;

  return opts.files && opts.files.length > 0
    ? { flags, components: [container], files: opts.files }
    : { flags, components: [container] };
}

/** Same unified Components V2 container without `flags`, for `interaction.update()`. */
export function buildV2Update(opts: Omit<V2CardOptions, "ephemeral">): {
  components: [ContainerBuilder];
  files?: AttachmentBuilder[];
} {
  const { components, files } = buildV2Card(opts);
  return files && files.length > 0 ? { components, files } : { components };
}
