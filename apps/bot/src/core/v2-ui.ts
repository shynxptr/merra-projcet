import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type MessageActionRowComponentBuilder,
} from "discord.js";

export interface V2Field {
  name: string;
  value: string;
  inline?: boolean;
}

export interface V2SectionRow {
  text: string;
  button?: ButtonBuilder;
  thumbnailUrl?: string;
}

export interface V2CardOptions {
  accentColor?: number | string;
  eyebrow?: string;
  title?: string;
  description?: string;
  /** Optional thumbnail on the right of the header (renders a modern 2-column SectionBuilder) */
  thumbnailUrl?: string;
  /** Optional inline sections with text on left + Button or Thumbnail accessory on right */
  sections?: V2SectionRow[];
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
 * Supports 2-column SectionBuilder (Thumbnail or Inline Accessory Button),
 * MediaGalleryBuilder, SeparatorBuilder, and unified ActionRows inside ContainerBuilder.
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

  if (opts.thumbnailUrl && (headerLines.length > 0 || opts.description)) {
    const sec = new SectionBuilder().setThumbnailAccessory(
      new ThumbnailBuilder().setURL(opts.thumbnailUrl)
    );
    if (headerLines.length > 0) {
      sec.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(headerLines.join("\n").slice(0, 3900))
      );
    }
    if (opts.description) {
      sec.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(opts.description.slice(0, 3900))
      );
    }
    container.addSectionComponents(sec);
  } else {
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
  }

  if (opts.sections && opts.sections.length > 0) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    );
    for (const s of opts.sections) {
      if (s.button) {
        const sec = new SectionBuilder()
          .addTextDisplayComponents(new TextDisplayBuilder().setContent(s.text.slice(0, 3900)))
          .setButtonAccessory(s.button);
        container.addSectionComponents(sec);
      } else if (s.thumbnailUrl) {
        const sec = new SectionBuilder()
          .addTextDisplayComponents(new TextDisplayBuilder().setContent(s.text.slice(0, 3900)))
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(s.thumbnailUrl));
        container.addSectionComponents(sec);
      } else {
        container.addTextDisplayComponents(
          new TextDisplayBuilder().setContent(s.text.slice(0, 3900))
        );
      }
    }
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

/** Same unified Components V2 container without `flags`, for `interaction.update()` / `message.edit()`. */
export function buildV2Update(opts: Omit<V2CardOptions, "ephemeral">): {
  components: [ContainerBuilder];
  files?: AttachmentBuilder[];
} {
  const { components, files } = buildV2Card(opts);
  return files && files.length > 0 ? { components, files } : { components };
}
