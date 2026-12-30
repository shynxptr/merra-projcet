import fs from "node:fs";
import path from "node:path";
import { GlobalFonts } from "@napi-rs/canvas";
import type { ScopedLogger } from "./logger.js";

const registeredFonts = new Set<string>();

export function sanitizeFontFamily(name: string): string {
  const clean = name.replace(/[^a-zA-Z0-9 _-]/g, "").trim();
  return clean || "CustomFont";
}

export function registerFontFile(
  filePath: string,
  familyName: string,
  logger?: ScopedLogger
): string {
  const safeFamily = sanitizeFontFamily(familyName);
  if (!fs.existsSync(filePath)) return safeFamily;
  try {
    GlobalFonts.registerFromPath(filePath, safeFamily);
    registeredFonts.add(safeFamily);
    logger?.info(`Registered custom font "${safeFamily}" from ${path.basename(filePath)}`);
  } catch (err) {
    logger?.warn(`Failed to register font ${filePath}:`, err);
  }
  return safeFamily;
}

export function listRegisteredFonts(): string[] {
  return Array.from(registeredFonts).sort((a, b) => a.localeCompare(b));
}
