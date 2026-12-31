import type { GuildConfig } from "@merra/shared";
import type { BotContext } from "./types.js";
import type { MemberPrefs } from "./phase2-db.js";

export type DmPrefKey =
  | "dmReminder"
  | "dmBookmark"
  | "dmTranscript"
  | "dmCapsule"
  | "dmBirthday"
  | "dmGiveaway";

/**
 * Safely sends a DM to a member respecting their /notifikasi toggles.
 * If DMs are closed or bot is offline, stores the message in the member's
 * Portal Fallback Inbox so nothing important is ever silently lost.
 */
export async function safeSendMemberDM(opts: {
  ctx: BotContext;
  guildId: string;
  userId: string;
  prefKey?: DmPrefKey;
  title: string;
  content: string;
  payload?: Parameters<import("discord.js").User["send"]>[0];
}): Promise<"dm" | "fallback" | "opted_out"> {
  const { ctx, guildId, userId, prefKey, title, content, payload } = opts;
  const prefs: MemberPrefs = ctx.db.p2.getMemberPrefs(guildId, userId);

  if (prefKey && !prefs[prefKey]) {
    return "opted_out";
  }

  try {
    const user = await ctx.client.users.fetch(userId).catch(() => null);
    if (user) {
      await user.send(payload ?? `**${title}**\n${content}`);
      return "dm";
    }
  } catch {
    // DM closed — fall through to fallback inbox
  }

  ctx.db.p2.pushFallbackMessage(guildId, userId, title, content);
  return "fallback";
}

export function getReadOnlyNotice(config: GuildConfig, moduleId: string): string | null {
  const msg = config.phase2?.announcements?.readOnlyModules?.[moduleId];
  return msg && msg.trim().length > 0 ? msg.trim() : null;
}

export function parseDurationMs(raw: string): number | null {
  const m = raw.trim().toLowerCase().match(/^(\d+)\s*(m|min|h|hr|jam|d|day|hari)$/);
  if (!m) return null;
  const val = Number(m[1]);
  const unit = m[2];
  if (!Number.isFinite(val) || val <= 0) return null;
  if (unit === "m" || unit === "min") return val * 60_000;
  if (unit === "h" || unit === "hr" || unit === "jam") return val * 3600_000;
  return val * 86400_000;
}

export function formatDurationShort(ms: number): string {
  const totalMin = Math.max(1, Math.round(ms / 60_000));
  if (totalMin < 60) return `${totalMin} menit`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hours < 24) return mins > 0 ? `${hours} jam ${mins} menit` : `${hours} jam`;
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH > 0 ? `${days} hari ${remH} jam` : `${days} hari`;
}

export function isWithinHourWindow(startHour: number, endHour: number, timezone = "Asia/Jakarta"): boolean {
  let hour = new Date().getUTCHours();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      hour12: false,
      timeZone: timezone,
    }).formatToParts(new Date());
    const hPart = parts.find((p) => p.type === "hour");
    if (hPart) hour = Number(hPart.value) % 24;
  } catch {
    // fallback UTC
  }
  if (startHour <= endHour) {
    return hour >= startHour && hour < endHour;
  }
  // Wraps midnight (e.g. 23:00 to 07:00)
  return hour >= startHour || hour < endHour;
}

export function getPublicSlugUrl(publicUrl: string, config: GuildConfig, subPath = ""): string {
  const base = publicUrl.replace(/\/$/, "");
  const slug = config.phase2?.publicSite?.slug?.trim();
  const root = slug ? `${base}/s/${encodeURIComponent(slug)}` : `${base}/s/${config.guildId}`;
  return subPath ? `${root}/${subPath.replace(/^\//, "")}` : root;
}
