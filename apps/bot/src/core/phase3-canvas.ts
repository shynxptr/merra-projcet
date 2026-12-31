import { createCanvas, loadImage, type SKRSContext2D } from "@napi-rs/canvas";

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

async function drawAvatar(ctx: SKRSContext2D, url: string | undefined, cx: number, cy: number, r: number, name: string, accent: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 4, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  let ok = false;
  if (url && url.startsWith("http")) {
    try {
      const img = await loadImage(url);
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
      ok = true;
    } catch {
      ok = false;
    }
  }
  if (!ok) {
    ctx.fillStyle = "#1E293B";
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = "#F8FAFC";
    ctx.font = `bold ${Math.round(r * 0.85)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((name || "M").slice(0, 2).toUpperCase(), cx, cy + 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
}

export async function renderRankCardPng(opts: {
  username: string;
  avatarUrl?: string;
  rank: number;
  overallLevel: number;
  chatLevel: number;
  chatXp: number;
  chatNeeded: number;
  voiceLevel: number;
  voiceXp: number;
  voiceNeeded: number;
  dailyStreak: number;
  levelPoints: number;
  accentColor?: string;
  serverName: string;
}): Promise<Buffer> {
  const width = 920;
  const height = 340;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const accent = opts.accentColor || "#7C83FD";
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#0B1120");
  grad.addColorStop(1, "#1E1B4B");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  drawRoundedRect(ctx, 24, 24, width - 48, height - 48, 22);
  ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  await drawAvatar(ctx, opts.avatarUrl, 118, 170, 66, opts.username, accent);

  // Header row
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 30px sans-serif";
  ctx.fillText(opts.username.slice(0, 22), 214, 88);

  ctx.fillStyle = accent;
  ctx.font = "bold 20px sans-serif";
  ctx.fillText(`RANK #${opts.rank}  ·  OVERALL LV. ${opts.overallLevel}`, 214, 118);

  // Top-right pills: Streak & Level Points
  drawRoundedRect(ctx, width - 310, 52, 130, 34, 17);
  ctx.fillStyle = "rgba(251, 146, 60, 0.2)";
  ctx.fill();
  ctx.fillStyle = "#FDBA74";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText(`🔥 ${opts.dailyStreak}d Streak`, width - 294, 74);

  drawRoundedRect(ctx, width - 170, 52, 124, 34, 17);
  ctx.fillStyle = "rgba(52, 211, 153, 0.2)";
  ctx.fill();
  ctx.fillStyle = "#6EE7B7";
  ctx.fillText(`🪙 ${opts.levelPoints} Pts`, width - 152, 74);

  // Chat XP bar
  const barW = 640;
  const chatPct = Math.min(1, opts.chatXp / Math.max(1, opts.chatNeeded));
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "bold 15px sans-serif";
  ctx.fillText(`💬 CHAT LV. ${opts.chatLevel}`, 214, 162);
  ctx.fillStyle = "#94A3B8";
  ctx.fillText(`${opts.chatXp} / ${opts.chatNeeded} XP`, 730, 162);
  drawRoundedRect(ctx, 214, 174, barW, 18, 9);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fill();
  drawRoundedRect(ctx, 214, 174, Math.max(18, Math.round(barW * chatPct)), 18, 9);
  ctx.fillStyle = accent;
  ctx.fill();

  // Voice XP bar
  const voicePct = Math.min(1, opts.voiceXp / Math.max(1, opts.voiceNeeded));
  ctx.fillStyle = "#CBD5E1";
  ctx.font = "bold 15px sans-serif";
  ctx.fillText(`🎙️ VOICE LV. ${opts.voiceLevel}`, 214, 232);
  ctx.fillStyle = "#94A3B8";
  ctx.fillText(`${opts.voiceXp} / ${opts.voiceNeeded} XP`, 730, 232);
  drawRoundedRect(ctx, 214, 244, barW, 18, 9);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fill();
  drawRoundedRect(ctx, 214, 244, Math.max(18, Math.round(barW * voicePct)), 18, 9);
  ctx.fillStyle = "#34D399";
  ctx.fill();

  ctx.fillStyle = "#64748B";
  ctx.font = "13px sans-serif";
  ctx.fillText(`${opts.serverName} · 3-Track Leveling & Level Points`, 214, 298);

  return canvas.toBuffer("image/png");
}

export async function renderLevelUpBannerPng(opts: {
  username: string;
  avatarUrl?: string;
  track: "chat" | "voice";
  newLevel: number;
  overallLevel: number;
  pointsGained: number;
  accentColor?: string;
}): Promise<Buffer> {
  const width = 820;
  const height = 240;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const accent = opts.accentColor || (opts.track === "voice" ? "#34D399" : "#7C83FD");
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#1E1B4B");
  grad.addColorStop(1, "#0F172A");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  drawRoundedRect(ctx, 18, 18, width - 36, height - 36, 20);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  await drawAvatar(ctx, opts.avatarUrl, 114, 120, 62, opts.username, accent);

  ctx.fillStyle = accent;
  ctx.font = "bold 18px sans-serif";
  ctx.fillText(`✨ ${opts.track === "voice" ? "VOICE" : "CHAT"} LEVEL UP!`, 204, 76);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 36px sans-serif";
  ctx.fillText(`${opts.username.slice(0, 20)} → Lv. ${opts.newLevel}`, 204, 126);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "18px sans-serif";
  ctx.fillText(`Overall Level: ${opts.overallLevel}  ·  +${opts.pointsGained} Level Points 🪙`, 204, 168);

  return canvas.toBuffer("image/png");
}

export async function renderNowPlayingCardPng(opts: {
  title: string;
  author: string;
  duration: string;
  requester: string;
  radioName: string;
  accentColor?: string;
  volume: number;
  loopMode: string;
  is247: boolean;
}): Promise<Buffer> {
  const width = 880;
  const height = 280;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const accent = opts.accentColor || "#0EA5E9";
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#090D16");
  grad.addColorStop(1, "#0F172A");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 12, height);

  // Vinyl / Equalizer badge
  ctx.beginPath();
  ctx.arc(124, 140, 74, 0, Math.PI * 2);
  ctx.fillStyle = "#111827";
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(124, 140, 24, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.fillStyle = accent;
  ctx.font = "bold 15px sans-serif";
  ctx.fillText(`📻 ${opts.radioName.toUpperCase()} · NOW PLAYING`, 232, 66);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 30px sans-serif";
  ctx.fillText(opts.title.slice(0, 36), 232, 114);

  ctx.fillStyle = "#94A3B8";
  ctx.font = "18px sans-serif";
  ctx.fillText(`${opts.author.slice(0, 34)}  ·  ${opts.duration}`, 232, 150);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "15px sans-serif";
  ctx.fillText(
    `Diminta oleh ${opts.requester}  ·  🔊 ${opts.volume}%  ·  🔁 ${opts.loopMode}${opts.is247 ? "  ·  ♾️ 24/7" : ""}`,
    232,
    218
  );

  return canvas.toBuffer("image/png");
}
