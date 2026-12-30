import { z } from "zod";

export const UploadedAssetSchema = z.object({
  id: z.string(),
  guildId: z.string(),
  name: z.string(),
  kind: z.enum(["banner", "background", "icon", "emoji", "font", "media"]),
  mimeType: z.string(),
  isAnimated: z.boolean(),
  filename: z.string(),
  url: z.string(),
  sizeBytes: z.number().int(),
  discordEmojiId: z.string().nullable().optional(),
  discordEmojiName: z.string().nullable().optional(),
  createdAt: z.string(),
});

export const EmojiBindingSchema = z.object({
  slotKey: z.string(),
  type: z.enum(["unicode", "application", "guild"]),
  value: z.string(), // unicode char or formatted <:name:id> / <a:name:id>
  emojiId: z.string().optional(),
  emojiName: z.string().optional(),
  animated: z.boolean().optional(),
  previewUrl: z.string().optional(),
});

export type UploadedAsset = z.infer<typeof UploadedAssetSchema>;
export type EmojiBinding = z.infer<typeof EmojiBindingSchema>;
