import { createCanvas, loadImage, type SKRSContext2D } from "@napi-rs/canvas";
import type { GuildConfig } from "@merra/shared";

function drawRoundedRect(ctx: SKRSContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(ctx: SKRSContext2D, text: string, maxWidth: number, maxLines = 4): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const test = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = word;
      if (lines.length >= maxLines) break;
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines.length > 0 ? lines : ["—"];
}

async function drawCircularAvatar(
  ctx: SKRSContext2D,
  avatarUrl: string | undefined,
  cx: number,
  cy: number,
  radius: number,
  fallbackInitial: string,
  ringColor: string
): Promise<void> {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
  ctx.fillStyle = ringColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();

  let drawn = false;
  if (avatarUrl && avatarUrl.startsWith("http")) {
    try {
      const img = await loadImage(avatarUrl);
      ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
      drawn = true;
    } catch {
      drawn = false;
    }
  }
  if (!drawn) {
    ctx.fillStyle = "#1E293B";
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = "#F8FAFC";
    ctx.font = `bold ${Math.round(radius * 0.9)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(fallbackInitial.slice(0, 2).toUpperCase(), cx, cy + 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
}

export async function renderProfileCardPng(opts: {
  config: GuildConfig;
  displayName: string;
  username: string;
  avatarUrl?: string;
  memberNumber: number;
  bio: string;
  introAnswers: Record<string, string>;
  badges: string[];
  headerAccent?: string;
  bannerUrl?: string | null;
  radioName?: string | null;
  levelSummary?: { overallLevel: number; chatLevel: number; voiceLevel: number; dailyStreak: number } | null;
  musicStats?: { songsPlayed: number; listenMinutes: number } | null;
  signature?: string;
  themeBgStart?: string;
  themeBgEnd?: string;
  isIntroMode?: boolean;
}): Promise<Buffer> {
  const width = 920;
  const height = 470;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const accent = opts.headerAccent || opts.config.brand.primaryColor || "#7C83FD";
  const bgStart = opts.themeBgStart || "#0F172A";
  const bgEnd = opts.themeBgEnd || "#1E1B4B";

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, bgStart);
  grad.addColorStop(1, bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Header accent strip or Custom Banner Background (from Murphy Music Card)
  let bannerDrawn = false;
  if (opts.bannerUrl && opts.bannerUrl.startsWith("http")) {
    try {
      const bImg = await loadImage(opts.bannerUrl);
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.drawImage(bImg, 0, 0, width, 148);
      ctx.restore();
      bannerDrawn = true;
    } catch {
      bannerDrawn = false;
    }
  }
  if (!bannerDrawn) {
    const headerGrad = ctx.createLinearGradient(0, 0, width, 120);
    headerGrad.addColorStop(0, accent);
    headerGrad.addColorStop(1, opts.config.brand.secondaryColor || "#34D399");
    ctx.fillStyle = headerGrad;
    ctx.fillRect(0, 0, width, 124);
  }

  // Glass body panel
  drawRoundedRect(ctx, 28, 74, width - 56, height - 102, 22);
  ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  await drawCircularAvatar(ctx, opts.avatarUrl, 116, 134, 58, opts.displayName || "M", accent);

  // Title & member number
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 30px sans-serif";
  ctx.fillText(opts.displayName.slice(0, 26), 196, 128);

  ctx.fillStyle = "#94A3B8";
  ctx.font = "15px sans-serif";
  const radioLabel = opts.radioName ? `  ·  📻 ${opts.radioName.slice(0, 20)}` : "";
  ctx.fillText(
    `@${opts.username}  ·  Member #${String(opts.memberNumber).padStart(4, "0")}${radioLabel}`,
    196,
    154
  );

  // Phase 3 Unified Stats Pills (top-right: Level + Streak + Music Plays)
  if (opts.levelSummary || opts.musicStats) {
    const parts: string[] = [];
    if (opts.levelSummary) {
      parts.push(`Lv.${opts.levelSummary.overallLevel} (💬${opts.levelSummary.chatLevel} 🎙️${opts.levelSummary.voiceLevel})`);
      if (opts.levelSummary.dailyStreak > 0) parts.push(`🔥${opts.levelSummary.dailyStreak}d`);
    }
    if (opts.musicStats && opts.musicStats.songsPlayed > 0) {
      parts.push(`🎵${opts.musicStats.songsPlayed}`);
    }
    if (parts.length > 0) {
      const text = parts.join(" · ");
      ctx.font = "bold 13px sans-serif";
      const pillW = Math.min(340, ctx.measureText(text).width + 24);
      drawRoundedRect(ctx, width - 48 - pillW, 96, pillW, 28, 14);
      ctx.fillStyle = "rgba(52, 211, 153, 0.18)";
      ctx.fill();
      ctx.fillStyle = "#A7F3D0";
      ctx.fillText(text, width - 48 - pillW + 12, 115);
    }
  }

  // Badges pill row
  const badgeLabels = opts.badges.slice(0, 5);
  let bx = 196;
  for (const b of badgeLabels) {
    const label = b.slice(0, 18);
    ctx.font = "bold 13px sans-serif";
    const tw = ctx.measureText(label).width + 20;
    drawRoundedRect(ctx, bx, 170, tw, 26, 13);
    ctx.fillStyle = "rgba(124, 131, 253, 0.25)";
    ctx.fill();
    ctx.fillStyle = "#E0E7FF";
    ctx.fillText(label, bx + 10, 188);
    bx += tw + 8;
  }

  // Bio or Intro fields
  const entries = Object.entries(opts.introAnswers).filter(([, v]) => Boolean(v?.trim()));
  if (opts.isIntroMode && entries.length > 0) {
    ctx.fillStyle = accent;
    ctx.font = "bold 16px sans-serif";
    ctx.fillText("👋 KARTU KENALAN MEMBER", 56, 232);

    const cols = entries.slice(0, 4);
    cols.forEach(([key, val], idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 56 + col * 412;
      const y = 250 + row * 72;
      drawRoundedRect(ctx, x, y, 392, 60, 12);
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.fill();
      ctx.fillStyle = "#94A3B8";
      ctx.font = "bold 12px sans-serif";
      ctx.fillText(key.toUpperCase().slice(0, 24), x + 14, y + 20);
      ctx.fillStyle = "#F8FAFC";
      ctx.font = "15px sans-serif";
      ctx.fillText(val.slice(0, 44), x + 14, y + 44);
    });
  } else {
    ctx.fillStyle = "#CBD5E1";
    ctx.font = "17px sans-serif";
    const lines = wrapText(ctx, opts.bio || "Belum mengisi bio — atur lewat /intro atau Member Portal!", 800, 3);
    lines.forEach((line, idx) => ctx.fillText(line, 56, 246 + idx * 28));

    if (entries.length > 0) {
      let sx = 56;
      entries.slice(0, 3).forEach(([k, v]) => {
        drawRoundedRect(ctx, sx, 336, 260, 52, 12);
        ctx.fillStyle = "rgba(255,255,255,0.05)";
        ctx.fill();
        ctx.fillStyle = "#94A3B8";
        ctx.font = "bold 11px sans-serif";
        ctx.fillText(k.toUpperCase().slice(0, 22), sx + 12, 354);
        ctx.fillStyle = "#F8FAFC";
        ctx.font = "14px sans-serif";
        ctx.fillText(v.slice(0, 28), sx + 12, 376);
        sx += 274;
      });
    }
  }

  // Signature footer
  if (opts.signature) {
    ctx.fillStyle = "#94A3B8";
    ctx.font = "italic 14px sans-serif";
    ctx.fillText(`✦ ${opts.signature.slice(0, 72)}`, 56, height - 42);
  }

  return canvas.toBuffer("image/png");
}

export async function renderMemberIdCardPng(opts: {
  config: GuildConfig;
  displayName: string;
  username: string;
  avatarUrl?: string;
  memberNumber: number;
  joinedAt: string;
  statusBadge: string;
}): Promise<Buffer> {
  const width = 820;
  const height = 460;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#0B1120");
  grad.addColorStop(1, "#1E293B");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Holographic accent stripe
  const stripe = ctx.createLinearGradient(0, 0, width, 0);
  stripe.addColorStop(0, opts.config.brand.primaryColor || "#7C83FD");
  stripe.addColorStop(0.5, "#E879F9");
  stripe.addColorStop(1, opts.config.brand.secondaryColor || "#34D399");
  ctx.fillStyle = stripe;
  ctx.fillRect(0, 0, width, 16);

  // Top bar
  ctx.fillStyle = "#94A3B8";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText("OFFICIAL COMMUNITY MEMBER ID", 44, 58);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText(opts.config.brand.serverName.slice(0, 32), 44, 90);

  // Member number badge
  drawRoundedRect(ctx, width - 210, 42, 166, 52, 14);
  ctx.fillStyle = "rgba(124,131,253,0.22)";
  ctx.fill();
  ctx.fillStyle = "#E0E7FF";
  ctx.font = "bold 26px monospace";
  ctx.fillText(`#${String(opts.memberNumber).padStart(4, "0")}`, width - 178, 77);

  await drawCircularAvatar(ctx, opts.avatarUrl, 130, 238, 78, opts.displayName || "M", "#7C83FD");

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 34px sans-serif";
  ctx.fillText(opts.displayName.slice(0, 24), 240, 210);
  ctx.fillStyle = "#94A3B8";
  ctx.font = "18px sans-serif";
  ctx.fillText(`@${opts.username}`, 240, 240);

  drawRoundedRect(ctx, 240, 260, 240, 34, 17);
  ctx.fillStyle = "rgba(52, 211, 153, 0.2)";
  ctx.fill();
  ctx.fillStyle = "#6EE7B7";
  ctx.font = "bold 15px sans-serif";
  ctx.fillText(`✦ ${opts.statusBadge.slice(0, 26)}`, 258, 282);

  ctx.fillStyle = "#94A3B8";
  ctx.font = "14px sans-serif";
  ctx.fillText(`Bergabung sejak: ${opts.joinedAt.slice(0, 10)}`, 240, 336);
  ctx.fillText("Terverifikasi oleh Project Merra Member Portal", 240, 362);

  // Decorative barcode bottom
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  for (let i = 0; i < 42; i++) {
    const bw = (i * 7 + opts.memberNumber) % 3 === 0 ? 5 : 2;
    ctx.fillRect(44 + i * 11, 396, bw, 32);
  }

  return canvas.toBuffer("image/png");
}

export async function renderDuoCardPng(opts: {
  serverName: string;
  userAName: string;
  userBName: string;
  avatarA?: string;
  avatarB?: string;
  caption: string;
  sinceDate: string;
}): Promise<Buffer> {
  const width = 840;
  const height = 400;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#1E1B4B");
  grad.addColorStop(0.5, "#312E81");
  grad.addColorStop(1, "#4C1D95");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#F9A8D4";
  ctx.font = "bold 16px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(`💞 BESTIE DUO · ${opts.serverName.toUpperCase()}`, width / 2, 52);

  await drawCircularAvatar(ctx, opts.avatarA, 250, 182, 74, opts.userAName, "#F472B6");
  await drawCircularAvatar(ctx, opts.avatarB, 590, 182, 74, opts.userBName, "#A78BFA");

  ctx.fillStyle = "#F472B6";
  ctx.font = "bold 44px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("♥", width / 2, 198);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 24px sans-serif";
  ctx.fillText(opts.userAName.slice(0, 20), 250, 294);
  ctx.fillText(opts.userBName.slice(0, 20), 590, 294);

  ctx.fillStyle = "#E2E8F0";
  ctx.font = "italic 18px sans-serif";
  ctx.fillText(`"${opts.caption.slice(0, 64)}"`, width / 2, 342);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "14px sans-serif";
  ctx.fillText(`Duo sejak ${opts.sinceDate.slice(0, 10)}`, width / 2, 372);
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

export async function renderTwibbonPng(opts: {
  avatarUrl?: string;
  displayName: string;
  frameName: string;
  primaryColor: string;
  secondaryColor: string;
  overlayAssetPath?: string | null;
}): Promise<Buffer> {
  const size = 768;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext("2d");

  // Background & Avatar
  ctx.fillStyle = "#0F172A";
  ctx.fillRect(0, 0, size, size);

  if (opts.avatarUrl && opts.avatarUrl.startsWith("http")) {
    try {
      const img = await loadImage(opts.avatarUrl);
      ctx.drawImage(img, 0, 0, size, size);
    } catch {
      // fallback gradient
      const bg = ctx.createLinearGradient(0, 0, size, size);
      bg.addColorStop(0, "#1E293B");
      bg.addColorStop(1, "#0F172A");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);
    }
  } else {
    const bg = ctx.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, "#1E293B");
    bg.addColorStop(1, "#0F172A");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#E2E8F0";
    ctx.font = "bold 200px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.displayName.slice(0, 2).toUpperCase(), size / 2, size / 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  // If custom uploaded overlay PNG exists, composite it; otherwise draw sleek vector frame
  let customOverlayDrawn = false;
  if (opts.overlayAssetPath) {
    try {
      const ov = await loadImage(opts.overlayAssetPath);
      ctx.drawImage(ov, 0, 0, size, size);
      customOverlayDrawn = true;
    } catch {
      customOverlayDrawn = false;
    }
  }

  if (!customOverlayDrawn) {
    const ring = ctx.createLinearGradient(0, 0, size, size);
    ring.addColorStop(0, opts.primaryColor || "#7C83FD");
    ring.addColorStop(1, opts.secondaryColor || "#34D399");
    ctx.strokeStyle = ring;
    ctx.lineWidth = 34;
    ctx.strokeRect(17, 17, size - 34, size - 34);

    // Bottom ribbon banner
    const ribbon = ctx.createLinearGradient(0, size - 130, size, size);
    ribbon.addColorStop(0, "rgba(15, 23, 42, 0.92)");
    ribbon.addColorStop(1, "rgba(30, 27, 75, 0.92)");
    ctx.fillStyle = ribbon;
    ctx.fillRect(0, size - 122, size, 122);

    ctx.fillStyle = opts.primaryColor || "#7C83FD";
    ctx.fillRect(0, size - 126, size, 6);

    ctx.fillStyle = "#F8FAFC";
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(opts.frameName.slice(0, 34), size / 2, size - 68);
    ctx.fillStyle = "#CBD5E1";
    ctx.font = "18px sans-serif";
    ctx.fillText(`✦ ${opts.displayName.slice(0, 32)} ✦`, size / 2, size - 32);
    ctx.textAlign = "left";
  }

  return canvas.toBuffer("image/png");
}

export async function renderQuoteCardPng(opts: {
  authorName: string;
  avatarUrl?: string;
  quote: string;
  serverName: string;
  primaryColor?: string;
}): Promise<Buffer> {
  const width = 900;
  const height = 420;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#090D16");
  grad.addColorStop(1, "#1E1B4B");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = opts.primaryColor || "#7C83FD";
  ctx.font = "bold 120px serif";
  ctx.globalAlpha = 0.25;
  ctx.fillText("“", 42, 132);
  ctx.globalAlpha = 1;

  await drawCircularAvatar(ctx, opts.avatarUrl, 136, 210, 68, opts.authorName, opts.primaryColor || "#7C83FD");

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "italic 28px serif";
  const lines = wrapText(ctx, `"${opts.quote}"`, 600, 5);
  lines.forEach((line, idx) => ctx.fillText(line, 244, 154 + idx * 40));

  ctx.fillStyle = "#A5B4FC";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText(`— ${opts.authorName}`, 244, 360);

  ctx.fillStyle = "#64748B";
  ctx.font = "14px sans-serif";
  ctx.fillText(opts.serverName, width - 220, 390);

  return canvas.toBuffer("image/png");
}

export async function renderGreetingCardPng(opts: {
  title: string;
  recipientName: string;
  senderName: string;
  message: string;
  sticker: string;
  accentColor: string;
  serverName: string;
}): Promise<Buffer> {
  const width = 900;
  const height = 500;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#1E1B4B");
  grad.addColorStop(1, "#0F172A");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Decorative inner border
  drawRoundedRect(ctx, 26, 26, width - 52, height - 52, 24);
  ctx.strokeStyle = opts.accentColor || "#F472B6";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = opts.accentColor || "#F472B6";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText(`${opts.sticker || "🎂"}  ${opts.title.toUpperCase()}  ${opts.sticker || "🎂"}`, width / 2, 92);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 36px sans-serif";
  ctx.fillText(`Untuk ${opts.recipientName.slice(0, 28)}`, width / 2, 152);

  ctx.fillStyle = "#E2E8F0";
  ctx.font = "22px sans-serif";
  const lines = wrapText(ctx, opts.message, 740, 5);
  lines.forEach((line, idx) => ctx.fillText(line, width / 2, 218 + idx * 36));

  ctx.fillStyle = "#A5B4FC";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText(`Dari: ${opts.senderName}  ·  ${opts.serverName}`, width / 2, height - 62);
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

export async function renderTimeCapsuleCardPng(opts: {
  username: string;
  message: string;
  createdAt: string;
  deliveredAt: string;
  serverName: string;
}): Promise<Buffer> {
  const width = 880;
  const height = 440;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#172554");
  grad.addColorStop(1, "#0F172A");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 20);
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  ctx.fill();
  ctx.strokeStyle = "#38BDF8";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#38BDF8";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText("⏳ KAPSUL WAKTU TERBUKA!", 58, 82);

  ctx.fillStyle = "#94A3B8";
  ctx.font = "15px sans-serif";
  ctx.fillText(`Ditulis oleh ${opts.username} pada ${opts.createdAt.slice(0, 10)} · Dibuka ${opts.deliveredAt.slice(0, 10)}`, 58, 112);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "22px sans-serif";
  const lines = wrapText(ctx, opts.message, 750, 6);
  lines.forEach((line, idx) => ctx.fillText(line, 58, 168 + idx * 36));

  ctx.fillStyle = "#64748B";
  ctx.font = "14px sans-serif";
  ctx.fillText(opts.serverName, 58, height - 48);

  return canvas.toBuffer("image/png");
}

// ============================================================================
// WAVE 2C RENDERERS: Giveaway Banner, Passport Book, Vinyl Track, Invite Card, Live Widget & Badge SVG
// ============================================================================
export async function renderGiveawayWinnerBannerPng(opts: {
  prize: string;
  winners: string[];
  serverName: string;
  totalParticipants: number;
  primaryColor?: string;
}): Promise<Buffer> {
  const width = 920;
  const height = 400;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#1E1B4B");
  grad.addColorStop(0.5, "#312E81");
  grad.addColorStop(1, "#0F172A");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 24);
  ctx.strokeStyle = opts.primaryColor || "#FBBF24";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#FDE68A";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText("🎉 SELAMAT KEPADA PEMENANG GIVEAWAY! 🎉", width / 2, 92);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 36px sans-serif";
  ctx.fillText(opts.prize.slice(0, 38), width / 2, 152);

  ctx.fillStyle = "#34D399";
  ctx.font = "bold 28px sans-serif";
  const winnerLine = opts.winners.length > 0 ? opts.winners.join(" · ") : "Belum ada peserta";
  ctx.fillText(winnerLine.slice(0, 52), width / 2, 232);

  ctx.fillStyle = "#94A3B8";
  ctx.font = "16px sans-serif";
  ctx.fillText(`Diundi secara adil dari ${opts.totalParticipants} peserta · ${opts.serverName}`, width / 2, 322);
  ctx.textAlign = "left";

  return canvas.toBuffer("image/png");
}

export async function renderPassportBookPng(opts: {
  username: string;
  serverName: string;
  stamps: Array<{ emoji: string; name: string; claimed: boolean }>;
  nextRewardText?: string;
}): Promise<Buffer> {
  const width = 900;
  const height = 480;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#1E293B");
  grad.addColorStop(1, "#0F172A");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#FBBF24";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText(`🛂 PASPOR EVENT · ${opts.serverName.toUpperCase()}`, 44, 54);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 30px sans-serif";
  ctx.fillText(`Koleksi Stempel ${opts.username}`, 44, 92);

  const claimedCount = opts.stamps.filter((s) => s.claimed).length;
  ctx.fillStyle = "#94A3B8";
  ctx.font = "15px sans-serif";
  ctx.fillText(`Terkumpul: ${claimedCount}/${opts.stamps.length} stempel${opts.nextRewardText ? ` · ${opts.nextRewardText}` : ""}`, 44, 120);

  // Stamp slots grid (4x2)
  const slots = opts.stamps.slice(0, 8);
  slots.forEach((s, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = 44 + col * 208;
    const y = 148 + row * 144;
    drawRoundedRect(ctx, x, y, 192, 124, 16);
    ctx.fillStyle = s.claimed ? "rgba(124, 131, 253, 0.22)" : "rgba(255, 255, 255, 0.04)";
    ctx.fill();
    ctx.strokeStyle = s.claimed ? "#818CF8" : "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = s.claimed ? "#F8FAFC" : "#475569";
    ctx.font = "bold 38px sans-serif";
    ctx.fillText(s.claimed ? s.emoji : "🔒", x + 96, y + 62);
    ctx.font = "bold 14px sans-serif";
    ctx.fillText(s.name.slice(0, 18), x + 96, y + 98);
    ctx.textAlign = "left";
  });

  return canvas.toBuffer("image/png");
}

export async function renderVinylTrackCardPng(opts: {
  title: string;
  artist: string;
  recommendedBy: string;
  note?: string;
  serverName: string;
  primaryColor?: string;
}): Promise<Buffer> {
  const width = 880;
  const height = 340;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#090D16");
  grad.addColorStop(1, "#1E1B4B");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Vinyl disc illustration on left
  const cx = 160;
  const cy = 170;
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.fillStyle = "#111827";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 78, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fillStyle = opts.primaryColor || "#7C83FD";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fillStyle = "#090D16";
  ctx.fill();

  ctx.fillStyle = "#A5B4FC";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText(`🎵 COMMUNITY PLAYLIST · ${opts.serverName.toUpperCase()}`, 308, 72);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText(opts.title.slice(0, 32), 308, 122);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "20px sans-serif";
  ctx.fillText(opts.artist.slice(0, 38), 308, 158);

  if (opts.note) {
    ctx.fillStyle = "#94A3B8";
    ctx.font = "italic 16px sans-serif";
    const lines = wrapText(ctx, `"${opts.note}"`, 520, 3);
    lines.forEach((line, idx) => ctx.fillText(line, 308, 206 + idx * 24));
  }

  ctx.fillStyle = "#6EE7B7";
  ctx.font = "bold 15px sans-serif";
  ctx.fillText(`Direkomendasikan oleh ${opts.recommendedBy}`, 308, 300);

  return canvas.toBuffer("image/png");
}

export async function renderPersonalInviteCardPng(opts: {
  inviterName: string;
  serverName: string;
  tagline: string;
  memberCount: number;
  primaryColor?: string;
}): Promise<Buffer> {
  const width = 900;
  const height = 420;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#0F172A");
  grad.addColorStop(1, "#312E81");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  drawRoundedRect(ctx, 32, 32, width - 64, height - 64, 24);
  ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
  ctx.fill();
  ctx.strokeStyle = opts.primaryColor || "#7C83FD";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = "#A5B4FC";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText(`💌 UNDANGAN SPESIAL DARI ${opts.inviterName.toUpperCase()}`, 72, 102);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 44px sans-serif";
  ctx.fillText(opts.serverName.slice(0, 28), 72, 174);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "20px sans-serif";
  const lines = wrapText(ctx, opts.tagline || "Yuk gabung nongkrong, berbagi karya, & kenalan di komunitas kita!", 740, 2);
  lines.forEach((line, idx) => ctx.fillText(line, 72, 224 + idx * 30));

  drawRoundedRect(ctx, 72, 306, 260, 44, 22);
  ctx.fillStyle = opts.primaryColor || "#7C83FD";
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 16px sans-serif";
  ctx.fillText(`✨ ${opts.memberCount} Member Bergabung`, 100, 334);

  return canvas.toBuffer("image/png");
}

export async function renderLiveServerWidgetPng(opts: {
  serverName: string;
  onlineCount: number;
  memberCount: number;
  primaryColor?: string;
}): Promise<Buffer> {
  const width = 560;
  const height = 160;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#0F172A");
  grad.addColorStop(1, "#1E1B4B");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = opts.primaryColor || "#7C83FD";
  ctx.fillRect(0, 0, 10, height);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 26px sans-serif";
  ctx.fillText(opts.serverName.slice(0, 28), 34, 62);

  ctx.fillStyle = "#34D399";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText(`● ${opts.onlineCount} Online`, 34, 104);

  ctx.fillStyle = "#94A3B8";
  ctx.font = "18px sans-serif";
  ctx.fillText(`·  ${opts.memberCount} Total Members`, 178, 104);

  ctx.fillStyle = "#64748B";
  ctx.font = "13px sans-serif";
  ctx.fillText("Live Community Widget · Project Merra", 34, 138);

  return canvas.toBuffer("image/png");
}

export function renderMiniPillBadgeSvg(serverName: string, onlineCount: number, primaryColor = "#7C83FD"): string {
  const safeName = serverName.replace(/[<>&"]/g, "").slice(0, 24);
  const right = `${onlineCount} online`;
  const leftW = Math.max(84, safeName.length * 7 + 22);
  const rightW = Math.max(76, right.length * 7 + 18);
  const totalW = leftW + rightW;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="24" role="img" aria-label="${safeName}: ${right}">
  <rect width="${leftW}" height="24" rx="6" fill="#0F172A"/>
  <rect x="${leftW - 4}" width="${rightW + 4}" height="24" rx="6" fill="${primaryColor}"/>
  <g fill="#F8FAFC" font-family="system-ui,sans-serif" font-size="11" font-weight="700" text-anchor="middle">
    <text x="${leftW / 2}" y="16">${safeName}</text>
    <text x="${leftW + rightW / 2}" y="16">${right}</text>
  </g>
</svg>`;
}

