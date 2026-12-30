import fs from "node:fs";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import {
  interpolateTemplate,
  type CardDesign,
  type UploadedAsset,
} from "@merra/shared";

export interface RenderCardOptions {
  design: CardDesign;
  variables: Record<string, string | number | undefined>;
  avatarUrl?: string;
  uploadsDir: string;
  getAsset: (assetId: string) => UploadedAsset | null;
}

export interface RenderedCardResult {
  buffer: Buffer;
  filename: string;
  mimeType: string;
}

function drawRoundedRect(
  ctx: ReturnType<ReturnType<typeof createCanvas>["getContext"]>,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function renderCard(options: RenderCardOptions): Promise<RenderedCardResult> {
  const { design, variables, avatarUrl, uploadsDir, getAsset } = options;

  // If user uploaded an animated GIF as a pure banner (no avatar, no badge, no text layers),
  // pass the raw animated GIF directly so Discord displays the full smooth animation!
  if (
    design.background.type === "asset" &&
    design.background.assetId &&
    !design.avatar.enabled &&
    !design.badge.enabled &&
    !design.glassBox?.enabled &&
    (design.imageLayers?.length ?? 0) === 0 &&
    design.textLayers.length === 0
  ) {
    const asset = getAsset(design.background.assetId);
    if (asset && asset.isAnimated) {
      const filePath = path.join(uploadsDir, asset.filename);
      if (fs.existsSync(filePath)) {
        return {
          buffer: fs.readFileSync(filePath),
          filename: `${design.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.gif`,
          mimeType: "image/gif",
        };
      }
    }
  }

  const canvas = createCanvas(design.width, design.height);
  const ctx = canvas.getContext("2d");

  // Rounded clip for the entire card
  ctx.save();
  drawRoundedRect(ctx, 0, 0, design.width, design.height, design.borderRadius);
  ctx.clip();

  // 1. Background Layer
  const bg = design.background;
  if (bg.type === "solid") {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, design.width, design.height);
  } else if (bg.type === "gradient") {
    const rad = ((bg.gradientAngle - 90) * Math.PI) / 180;
    const cx = design.width / 2;
    const cy = design.height / 2;
    const halfLen = Math.hypot(design.width, design.height) / 2;
    const grad = ctx.createLinearGradient(
      cx - Math.cos(rad) * halfLen,
      cy - Math.sin(rad) * halfLen,
      cx + Math.cos(rad) * halfLen,
      cy + Math.sin(rad) * halfLen
    );
    grad.addColorStop(0, bg.gradientStart);
    grad.addColorStop(1, bg.gradientEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, design.width, design.height);
  } else if (bg.type === "asset" && bg.assetId) {
    const asset = getAsset(bg.assetId);
    let drewAsset = false;
    if (asset) {
      const filePath = path.join(uploadsDir, asset.filename);
      if (fs.existsSync(filePath)) {
        try {
          const img = await loadImage(fs.readFileSync(filePath));
          // Cover fit
          const scale = Math.max(design.width / img.width, design.height / img.height);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const dx = (design.width - drawW) / 2;
          const dy = (design.height - drawH) / 2;
          ctx.drawImage(img, dx, dy, drawW, drawH);
          drewAsset = true;
        } catch {
          // fall back to solid color below
        }
      }
    }
    if (!drewAsset) {
      ctx.fillStyle = bg.color;
      ctx.fillRect(0, 0, design.width, design.height);
    }
  }

  // Optional Overlay Tint
  if (bg.overlayOpacity > 0) {
    ctx.save();
    ctx.globalAlpha = bg.overlayOpacity;
    ctx.fillStyle = bg.overlayColor;
    ctx.fillRect(0, 0, design.width, design.height);
    ctx.restore();
  }

  // 1.5 Optional Frosted Glass Box behind text
  if (design.glassBox?.enabled) {
    const g = design.glassBox;
    ctx.save();
    drawRoundedRect(ctx, g.x, g.y, g.width, g.height, g.borderRadius);
    ctx.globalAlpha = g.opacity;
    ctx.fillStyle = g.color;
    ctx.fill();
    if (g.borderOpacity > 0) {
      ctx.globalAlpha = g.borderOpacity;
      ctx.strokeStyle = g.borderColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 1.75 Custom Image / Logo / Watermark Overlay Layers
  for (const imgLayer of design.imageLayers ?? []) {
    const asset = getAsset(imgLayer.assetId);
    if (!asset) continue;
    const filePath = path.join(uploadsDir, asset.filename);
    if (!fs.existsSync(filePath)) continue;
    try {
      const img = await loadImage(fs.readFileSync(filePath));
      ctx.save();
      ctx.globalAlpha = imgLayer.opacity;
      ctx.drawImage(
        img,
        imgLayer.x - imgLayer.width / 2,
        imgLayer.y - imgLayer.height / 2,
        imgLayer.width,
        imgLayer.height
      );
      ctx.restore();
    } catch {
      // ignore corrupted overlay
    }
  }

  // 2. Avatar Layer
  if (design.avatar.enabled) {
    const av = design.avatar;
    const half = av.size / 2;
    const left = av.x - half;
    const top = av.y - half;

    if (av.ringEnabled && av.ringWidth > 0) {
      ctx.save();
      ctx.shadowColor = av.ringColor;
      ctx.shadowBlur = av.glowBlur;
      ctx.strokeStyle = av.ringColor;
      ctx.lineWidth = av.ringWidth;
      if (av.shape === "circle") {
        ctx.beginPath();
        ctx.arc(av.x, av.y, half + av.ringWidth / 2, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const pad = av.ringWidth / 2;
        const r = av.shape === "rounded" ? 24 + pad : 0;
        drawRoundedRect(
          ctx,
          left - pad,
          top - pad,
          av.size + av.ringWidth,
          av.size + av.ringWidth,
          r
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    if (av.shape === "circle") {
      ctx.beginPath();
      ctx.arc(av.x, av.y, half, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
    } else {
      const r = av.shape === "rounded" ? 24 : 0;
      drawRoundedRect(ctx, left, top, av.size, av.size, r);
      ctx.clip();
    }

    let drewAvatar = false;
    if (avatarUrl) {
      try {
        const img = await loadImage(avatarUrl);
        ctx.drawImage(img, left, top, av.size, av.size);
        drewAvatar = true;
      } catch {
        // ignore fetch failure
      }
    }
    if (!drewAvatar) {
      ctx.fillStyle = "#27272A";
      ctx.fillRect(left, top, av.size, av.size);
    }
    ctx.restore();
  }

  // 3. Badge Pill Layer
  if (design.badge.enabled) {
    const b = design.badge;
    const label = interpolateTemplate(b.text, variables);
    ctx.save();
    ctx.font = "700 15px sans-serif";
    const metrics = ctx.measureText(label);
    const padX = 18;
    const dotSpace = 16;
    const pillW = metrics.width + padX * 2 + dotSpace;
    const pillH = 34;
    const px = b.x - pillW / 2;
    const py = b.y - pillH / 2;

    drawRoundedRect(ctx, px, py, pillW, pillH, pillH / 2);
    ctx.fillStyle = b.bgColor;
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = b.borderColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Dot
    ctx.beginPath();
    ctx.arc(px + padX + 4, b.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = b.dotColor;
    ctx.fill();

    // Label
    ctx.fillStyle = b.textColor;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(label, px + padX + dotSpace, b.y + 0.5);
    ctx.restore();
  }

  // 4. Text Layers
  for (const layer of design.textLayers) {
    const text = interpolateTemplate(layer.text, variables);
    ctx.save();
    ctx.font = `${layer.fontWeight} ${layer.fontSize}px ${layer.fontFamily}`;
    ctx.fillStyle = layer.color;
    ctx.textAlign = layer.align;
    ctx.textBaseline = "middle";
    if (layer.shadowBlur > 0) {
      ctx.shadowColor = layer.shadowColor;
      ctx.shadowBlur = layer.shadowBlur;
    }
    if (layer.letterSpacing > 0) {
      // Manual letter-spacing render for crisp tracked headings
      const chars = Array.from(text);
      const widths = chars.map((ch) => ctx.measureText(ch).width);
      const totalWidth =
        widths.reduce((sum, w) => sum + w, 0) + layer.letterSpacing * Math.max(0, chars.length - 1);
      let cursorX =
        layer.align === "center"
          ? layer.x - totalWidth / 2
          : layer.align === "right"
            ? layer.x - totalWidth
            : layer.x;
      ctx.textAlign = "left";
      for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], cursorX, layer.y);
        cursorX += widths[i] + layer.letterSpacing;
      }
    } else {
      ctx.fillText(text, layer.x, layer.y);
    }
    ctx.restore();
  }

  ctx.restore();

  const buffer = canvas.toBuffer("image/png");
  return {
    buffer,
    filename: `${design.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.png`,
    mimeType: "image/png",
  };
}
