import { z } from "zod";
import { HexColorSchema } from "./template.js";

export const CardTextLayerSchema = z.object({
  id: z.string(),
  text: z.string(),
  x: z.number(),
  y: z.number(),
  fontSize: z.number().min(8).max(160).default(36),
  fontWeight: z.enum(["400", "500", "600", "700", "800"]).default("700"),
  fontFamily: z.string().default("sans-serif"),
  color: HexColorSchema.default("#FFFFFF"),
  align: z.enum(["left", "center", "right"]).default("left"),
  letterSpacing: z.number().min(0).max(20).default(0),
  shadowColor: HexColorSchema.default("#000000"),
  shadowBlur: z.number().min(0).max(40).default(8),
});

export const CardAvatarLayerSchema = z.object({
  enabled: z.boolean().default(true),
  x: z.number().default(150),
  y: z.number().default(160),
  size: z.number().min(32).max(400).default(150),
  shape: z.enum(["circle", "rounded", "square"]).default("circle"),
  ringEnabled: z.boolean().default(true),
  ringColor: HexColorSchema.default("#7C83FD"),
  ringWidth: z.number().min(0).max(24).default(6),
  glowBlur: z.number().min(0).max(60).default(24),
});

export const CardBadgeLayerSchema = z.object({
  enabled: z.boolean().default(true),
  text: z.string().default("MEMBER #{member_count}"),
  x: z.number().default(820),
  y: z.number().default(46),
  bgColor: HexColorSchema.default("#111318"),
  borderColor: HexColorSchema.default("#7C83FD"),
  textColor: HexColorSchema.default("#FFFFFF"),
  dotColor: HexColorSchema.default("#34D399"),
});

export const CardImageLayerSchema = z.object({
  id: z.string(),
  assetId: z.string(),
  x: z.number().default(900),
  y: z.number().default(260),
  width: z.number().min(16).max(1200).default(96),
  height: z.number().min(16).max(800).default(96),
  opacity: z.number().min(0.05).max(1).default(0.9),
});

export const CardGlassBoxSchema = z.object({
  enabled: z.boolean().default(false),
  x: z.number().default(245),
  y: z.number().default(62),
  width: z.number().min(80).max(1500).default(700),
  height: z.number().min(40).max(850).default(196),
  borderRadius: z.number().min(0).max(48).default(20),
  color: HexColorSchema.default("#0B0C10"),
  opacity: z.number().min(0.05).max(0.95).default(0.55),
  borderColor: HexColorSchema.default("#FFFFFF"),
  borderOpacity: z.number().min(0).max(1).default(0.14),
});

export const CardDesignSchema = z.object({
  id: z.string().min(1),
  moduleId: z.string().min(1),
  name: z.string().min(1),
  width: z.number().int().min(320).max(1600).default(1000),
  height: z.number().int().min(160).max(900).default(320),
  borderRadius: z.number().int().min(0).max(64).default(24),
  background: z.object({
    type: z.enum(["solid", "gradient", "asset"]).default("gradient"),
    color: HexColorSchema.default("#11131A"),
    gradientStart: HexColorSchema.default("#11131A"),
    gradientEnd: HexColorSchema.default("#1F2333"),
    gradientAngle: z.number().min(0).max(360).default(135),
    assetId: z.string().optional(),
    overlayColor: HexColorSchema.default("#090A0F"),
    overlayOpacity: z.number().min(0).max(0.95).default(0.35),
  }),
  glassBox: CardGlassBoxSchema.default({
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
  }),
  avatar: CardAvatarLayerSchema,
  badge: CardBadgeLayerSchema,
  imageLayers: z.array(CardImageLayerSchema).default([]),
  textLayers: z.array(CardTextLayerSchema).default([]),
});

export type CardImageLayer = z.infer<typeof CardImageLayerSchema>;
export type CardGlassBox = z.infer<typeof CardGlassBoxSchema>;
export type CardTextLayer = z.infer<typeof CardTextLayerSchema>;
export type CardDesign = z.infer<typeof CardDesignSchema>;

export function createNeutralWelcomeCard(): CardDesign {
  return {
    id: "welcome.join",
    moduleId: "welcome",
    name: "Welcome Banner Card",
    width: 1000,
    height: 320,
    borderRadius: 24,
    background: {
      type: "gradient",
      color: "#11131A",
      gradientStart: "#11131A",
      gradientEnd: "#1E2235",
      gradientAngle: 135,
      overlayColor: "#090A0F",
      overlayOpacity: 0.35,
    },
    glassBox: {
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
    },
    avatar: {
      enabled: true,
      x: 155,
      y: 160,
      size: 156,
      shape: "circle",
      ringEnabled: true,
      ringColor: "#7C83FD",
      ringWidth: 6,
      glowBlur: 24,
    },
    badge: {
      enabled: true,
      text: "MEMBER #{member_count}",
      x: 825,
      y: 48,
      bgColor: "#111318",
      borderColor: "#7C83FD",
      textColor: "#F4F4F5",
      dotColor: "#34D399",
    },
    imageLayers: [],
    textLayers: [
      {
        id: "txt-eyebrow",
        text: "{server_name} · WELCOME",
        x: 275,
        y: 118,
        fontSize: 18,
        fontWeight: "600",
        fontFamily: "sans-serif",
        color: "#A1A1AA",
        align: "left",
        letterSpacing: 3,
        shadowColor: "#000000",
        shadowBlur: 4,
      },
      {
        id: "txt-title",
        text: "{display_name}",
        x: 275,
        y: 175,
        fontSize: 54,
        fontWeight: "800",
        fontFamily: "sans-serif",
        color: "#FFFFFF",
        align: "left",
        letterSpacing: 0,
        shadowColor: "#000000",
        shadowBlur: 12,
      },
      {
        id: "txt-sub",
        text: "@{username}",
        x: 275,
        y: 222,
        fontSize: 24,
        fontWeight: "500",
        fontFamily: "sans-serif",
        color: "#D4D4D8",
        align: "left",
        letterSpacing: 0,
        shadowColor: "#000000",
        shadowBlur: 6,
      },
    ],
  };
}
