import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { CardDesignSchema, SAMPLE_VARIABLES, getPlanLimits, type UploadedAsset } from "@merra/shared";
import { renderCard } from "../../core/canvas-renderer.js";
import { registerFontFile } from "../../core/font-registry.js";
import { requireAdmin, requireStaff } from "../auth.js";
import { rateLimit } from "../security.js";
import type { AppHono, RouteDeps } from "./types.js";

const ALLOWED_MIME = new Map<string, string>([
  ["image/png", ".png"],
  ["image/gif", ".gif"],
  ["image/webp", ".webp"],
  ["image/jpeg", ".jpg"],
  ["font/ttf", ".ttf"],
  ["font/otf", ".otf"],
  ["application/x-font-ttf", ".ttf"],
  ["application/x-font-otf", ".otf"],
  ["application/font-sfnt", ".ttf"],
  ["application/octet-stream", ".ttf"],
]);

function resolveUploadExtension(file: File): string | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".ttf")) return ".ttf";
  if (lower.endsWith(".otf")) return ".otf";
  return ALLOWED_MIME.get(file.type) ?? null;
}

export function registerAssetRoutes(api: AppHono, deps: RouteDeps): void {
  const { env, db, bot, logger } = deps;
  const previewLimiter = rateLimit({ windowMs: 60_000, max: 120, keyPrefix: "preview" });

  api.get("/guilds/:guildId/assets", (c) => {
    const guildId = c.req.param("guildId");
    return c.json({ assets: db.listAssets(guildId) });
  });

  api.post("/guilds/:guildId/assets", requireStaff(), async (c) => {
    const guildId = c.req.param("guildId")!;
    const user = c.get("user");
    const guildCfg = db.getGuildConfig(guildId);
    const limits = getPlanLimits(guildCfg.plan);
    if (db.listAssets(guildId).length >= limits.maxAssets) {
      return c.json({ error: `Plan limit reached: max ${limits.maxAssets} uploaded assets.` }, 403);
    }
    const form = await c.req.parseBody();
    const file = form["file"];
    if (!(file instanceof File)) {
      return c.json({ error: "Missing file upload" }, 400);
    }

    const ext = resolveUploadExtension(file);
    if (!ext) {
      return c.json(
        { error: "Only PNG, GIF, WebP, JPG, TTF, and OTF files are supported." },
        400
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      return c.json({ error: "File too large (max 10 MB)." }, 400);
    }

    const isFontFile = ext === ".ttf" || ext === ".otf";
    const kindRaw = isFontFile ? "font" : String(form["kind"] || "media");
    const kind = (
      ["banner", "background", "icon", "emoji", "font", "media"].includes(kindRaw)
        ? kindRaw
        : "media"
    ) as UploadedAsset["kind"];
    const name = String(form["name"] || file.name.replace(/\.[^.]+$/, "")).slice(0, 64);
    const registerDiscordEmoji =
      !isFontFile && String(form["registerDiscordEmoji"] || "false") === "true";

    const id = crypto.randomUUID().slice(0, 12);
    const filename = `${guildId}_${id}${ext}`;
    const arrayBuf = await file.arrayBuffer();
    let buffer: Buffer = Buffer.from(arrayBuf);
    const optimizeImage = String(form["optimizeImage"] || "false") === "true";

    if (optimizeImage && !isFontFile && file.type !== "image/gif") {
      try {
        const img = await loadImage(buffer);
        const maxDim = 1600;
        if (img.width > maxDim || img.height > maxDim) {
          const ratio = Math.min(maxDim / img.width, maxDim / img.height);
          const targetW = Math.round(img.width * ratio);
          const targetH = Math.round(img.height * ratio);
          const canvas = createCanvas(targetW, targetH);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, targetW, targetH);
          buffer = Buffer.from(canvas.toBuffer("image/png"));
        }
      } catch {
        // keep original buffer
      }
    }

    const fullPath = path.join(env.uploadsDir, filename);
    fs.writeFileSync(fullPath, buffer);

    if (isFontFile) {
      registerFontFile(fullPath, name, logger);
    }

    let discordEmojiId: string | null = null;
    let discordEmojiName: string | null = null;

    if (registerDiscordEmoji && bot.isOnline && bot.client.application) {
      try {
        const cleanEmojiName = name.replace(/[^a-zA-Z0-9_]/g, "_").slice(0, 32) || `merra_${id}`;
        const created = await bot.client.application.emojis.create({
          attachment: buffer,
          name: cleanEmojiName,
        });
        discordEmojiId = created.id;
        discordEmojiName = created.name ?? cleanEmojiName;
      } catch (err) {
        logger.warn("Failed to register Discord Application Emoji (asset still saved locally):", err);
      }
    }

    const asset: UploadedAsset = db.insertAsset({
      id,
      guildId,
      name,
      kind,
      mimeType: file.type,
      isAnimated: file.type === "image/gif",
      filename,
      url: `/uploads/${filename}`,
      sizeBytes: buffer.length,
      discordEmojiId,
      discordEmojiName,
      createdAt: new Date().toISOString(),
    });

    db.addAuditLog(guildId, user.id, user.username, "asset.upload", { id: asset.id, name, kind });
    return c.json({ asset }, 201);
  });

  api.delete("/guilds/:guildId/assets/:assetId", requireAdmin(), (c) => {
    const guildId = c.req.param("guildId")!;
    const assetId = c.req.param("assetId")!;
    const user = c.get("user");
    const existing = db.getAsset(assetId);
    if (!existing || existing.guildId !== guildId) {
      return c.json({ error: "Asset not found in this guild" }, 404);
    }
    const removed = db.deleteAsset(assetId);
    if (!removed) return c.json({ error: "Asset not found" }, 404);
    const fullPath = path.join(env.uploadsDir, removed.filename);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    db.addAuditLog(guildId, user.id, user.username, "asset.delete", { id: assetId });
    return c.json({ ok: true });
  });

  api.post("/guilds/:guildId/cards/preview", previewLimiter, async (c) => {
    const guildId = c.req.param("guildId")!;
    const body = await c.req.json();
    const rawDesign = body && typeof body === "object" && "design" in body ? body.design : body;
    const customVars =
      body && typeof body === "object" && "variables" in body && typeof body.variables === "object"
        ? (body.variables as Record<string, string>)
        : {};
    const parsed = CardDesignSchema.safeParse(rawDesign);
    if (!parsed.success) {
      return c.json({ error: "Invalid card design", details: parsed.error.flatten() }, 400);
    }

    const cfg = db.getGuildConfig(guildId);
    const rendered = await renderCard({
      design: parsed.data,
      variables: {
        ...SAMPLE_VARIABLES,
        ...(cfg.customVariables ?? {}),
        server_name: cfg.brand.serverName,
        ...customVars,
      },
      uploadsDir: env.uploadsDir,
      getAsset: (id) => db.getAsset(id),
    });

    return c.body(new Uint8Array(rendered.buffer), 200, {
      "Content-Type": rendered.mimeType,
      "Cache-Control": "no-store",
    });
  });
}
