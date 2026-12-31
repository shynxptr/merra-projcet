import { Hono } from "hono";
import type { SessionUser } from "../auth.js";
import type { RouteDeps } from "./types.js";
import {
  renderLiveServerWidgetPng,
  renderMiniPillBadgeSvg,
  renderPersonalInviteCardPng,
} from "../../core/phase2-canvas.js";
import { modules } from "../../modules/index.js";

export function resolveGuildIdBySlugOrId(deps: RouteDeps, guildOrSlug: string): string {
  const clean = decodeURIComponent(guildOrSlug).trim().toLowerCase();
  const rows = deps.db.p2.db.prepare("SELECT guild_id FROM guild_configs").all() as Array<{ guild_id: string }>;
  for (const row of rows) {
    const gid = String(row.guild_id);
    if (gid.toLowerCase() === clean) return gid;
    const cfg = deps.db.getGuildConfig(gid);
    if (cfg.phase2.publicSite.slug && cfg.phase2.publicSite.slug.trim().toLowerCase() === clean) {
      return gid;
    }
  }
  return guildOrSlug;
}

export function registerPublicSiteRoutes(
  pub: Hono<{ Variables: { user: SessionUser } }>,
  deps: RouteDeps
): void {
  const { db, bot } = deps;

  // Full Public Visitor Site payload (NO LOGIN REQUIRED)
  pub.get("/:guildOrSlug/site", (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("guildOrSlug"));
    const cfg = db.getGuildConfig(guildId);
    if (!cfg.phase2.publicSite.enabled) {
      return c.json({ error: "Halaman publik server ini sedang dinonaktifkan oleh admin." }, 403);
    }
    db.p2.bumpMetric(guildId, "page_views");

    const liveGuild = bot.client.guilds.cache.get(guildId);
    const memberCount = liveGuild?.memberCount ?? Math.max(42, db.p2.listProfiles(guildId, 200).length);
    const onlineCount = liveGuild
      ? liveGuild.members.cache.filter((m) => m.presence?.status && m.presence.status !== "offline").size
      : Math.max(12, Math.round(memberCount * 0.35));

    const commands = modules.flatMap((m) =>
      (m.commands ?? []).map((cmd) => ({
        name: `/${cmd.data.name}`,
        description: cmd.data.description,
        moduleId: cmd.moduleId,
      }))
    );

    const tickets = db.p2.listTickets(guildId);
    const rated = tickets.filter((t) => typeof t.rating === "number");
    const avgTicketRating = rated.length > 0 ? Number((rated.reduce((a, b) => a + (b.rating ?? 0), 0) / rated.length).toFixed(2)) : null;

    return c.json({
      guildId,
      server: {
        name: liveGuild?.name || cfg.brand.serverName,
        iconUrl: liveGuild?.iconURL({ extension: "png", size: 256 }) || null,
        memberCount,
        onlineCount,
        boostCount: liveGuild?.premiumSubscriptionCount ?? db.p2.listBoosterRoles(guildId).length,
        botOnline: bot.client.isReady(),
        pingMs: bot.client.isReady() ? Math.max(0, bot.client.ws.ping) : 0,
        uptimeSeconds: Math.floor(process.uptime()),
      },
      brand: cfg.brand,
      publicSite: cfg.phase2.publicSite,
      announcements: {
        countdowns: cfg.phase2.announcements.countdowns.filter((cd) => cd.enabled),
        communityGoal: cfg.phase2.announcements.communityGoal,
        pulseCheck: cfg.phase2.announcements.pulseCheck,
        pulseSummary: db.p2.getPulseSummary(guildId, cfg.phase2.announcements.pulseCheck.id),
      },
      newsArchive: db.p2.listInboxDrafts(guildId, "published", 12),
      giveaways: db.p2.listGiveaways(guildId, true),
      memories: db.p2.listMemories(guildId, { status: "approved", limit: 36 }),
      showcase: db.p2.listShowcasePosts(guildId, undefined, 24),
      playlist: db.p2.listPlaylistTracks(guildId, 30),
      recs: db.p2.listRecommendations(guildId, undefined, 30),
      shoutouts: db.p2.listShoutouts(guildId, { status: "approved" }),
      lore: db.p2.listLoreTerms(guildId, "approved"),
      quotes: db.p2.listQuotes(guildId, 24),
      timeline: db.p2.listTimelineEvents(guildId),
      boosters: db.p2.listBoosterRoles(guildId),
      boosterPerks: cfg.phase2.booster.perksList,
      guide: {
        rules: cfg.phase2.guide.rules,
        topics: cfg.phase2.guide.topics,
        resources: cfg.phase2.guide.resources,
      },
      commands,
      birthdays: db.p2.listUpcomingBirthdays(guildId).map((p) => ({
        userId: p.userId,
        displayName: p.displayName,
        birthdayMd: p.birthdayMd,
      })),
      badges: cfg.phase2.profiles.badges,
      passportStamps: cfg.phase2.community.passportStamps,
      avgTicketRating: cfg.phase2.tickets.showPublicRatingBadge ? avgTicketRating : null,
      metrics: db.p2.getPublicMetrics(guildId),
    });
  });

  // Public Member Profile View (/m/:userId)
  pub.get("/:guildOrSlug/member/:userId", (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("guildOrSlug"));
    const userId = c.req.param("userId");
    const cfg = db.getGuildConfig(guildId);
    const profile = db.p2.getProfile(guildId, userId);
    if (!profile) return c.json({ error: "Profil member belum dibuat." }, 404);
    return c.json({
      serverName: cfg.brand.serverName,
      brand: cfg.brand,
      profile,
      duo: db.p2.getUserDuo(guildId, userId),
      guestbook: profile.guestbookEnabled ? db.p2.listGuestbookEntries(guildId, userId, "guestbook") : [],
      wishes: db.p2.listGuestbookEntries(guildId, userId, "wish"),
      badgesCatalog: cfg.phase2.profiles.badges,
    });
  });

  // Public JSON Feed
  pub.get("/:guildOrSlug/feed.json", (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("guildOrSlug"));
    const cfg = db.getGuildConfig(guildId);
    return c.json({
      version: "https://jsonfeed.org/version/1.1",
      title: `${cfg.brand.serverName} — Community Feed`,
      items: [
        ...db.p2.listInboxDrafts(guildId, "published", 10).map((d) => ({
          id: d.id,
          title: d.title,
          content_text: d.summary,
          date_published: d.createdAt,
          tags: ["announcement", d.kind],
        })),
        ...db.p2.listMemories(guildId, { status: "approved", limit: 10 }).map((m) => ({
          id: m.id,
          title: `Kenangan: ${m.eventTag}`,
          content_text: m.caption,
          image: m.imageUrl || undefined,
          date_published: m.createdAt,
          tags: ["memory", m.eventTag],
        })),
      ],
    });
  });

  // Dynamic Live Server Widget PNG
  pub.get("/:guildOrSlug/widget.png", async (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("guildOrSlug"));
    const cfg = db.getGuildConfig(guildId);
    const liveGuild = bot.client.guilds.cache.get(guildId);
    const memberCount = liveGuild?.memberCount ?? 42;
    const onlineCount = liveGuild
      ? liveGuild.members.cache.filter((m) => m.presence?.status && m.presence.status !== "offline").size
      : 15;
    const png = await renderLiveServerWidgetPng({
      serverName: liveGuild?.name || cfg.brand.serverName,
      onlineCount,
      memberCount,
      primaryColor: cfg.brand.primaryColor,
    });
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=120" });
  });

  // Mini Pill Badge SVG (for GitHub README / Bio / Forum)
  pub.get("/:guildOrSlug/badge.svg", (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("guildOrSlug"));
    const cfg = db.getGuildConfig(guildId);
    const liveGuild = bot.client.guilds.cache.get(guildId);
    const onlineCount = liveGuild
      ? liveGuild.members.cache.filter((m) => m.presence?.status && m.presence.status !== "offline").size
      : 15;
    const svg = renderMiniPillBadgeSvg(liveGuild?.name || cfg.brand.serverName, onlineCount, cfg.brand.primaryColor);
    return c.body(svg, 200, { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=120" });
  });

  // Personal Invite Card Generator ("Buat Kartu Ajak Teman")
  pub.get("/:guildOrSlug/invite-card.png", async (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("guildOrSlug"));
    const by = (c.req.query("by") || "Temanmu").slice(0, 32);
    const cfg = db.getGuildConfig(guildId);
    const liveGuild = bot.client.guilds.cache.get(guildId);
    const png = await renderPersonalInviteCardPng({
      inviterName: by,
      serverName: liveGuild?.name || cfg.brand.serverName,
      tagline: cfg.phase2.publicSite.heroDescription,
      memberCount: liveGuild?.memberCount ?? 42,
      primaryColor: cfg.brand.primaryColor,
    });
    db.p2.bumpMetric(guildId, "cards_generated");
    return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
  });

  // Kejutan Randomizer (random memory / track / quote / lore)
  pub.get("/:guildOrSlug/kejutan", (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("guildOrSlug"));
    const kind = c.req.query("kind") || "memory";
    if (kind === "track") {
      const list = db.p2.listPlaylistTracks(guildId, 100);
      return c.json({ item: list.length ? list[Math.floor(Math.random() * list.length)] : null });
    }
    if (kind === "quote") {
      const list = db.p2.listQuotes(guildId, 100);
      return c.json({ item: list.length ? list[Math.floor(Math.random() * list.length)] : null });
    }
    const list = db.p2.listMemories(guildId, { status: "approved", limit: 100 });
    return c.json({ item: list.length ? list[Math.floor(Math.random() * list.length)] : null });
  });

  // Track Join Discord CTA click
  pub.post("/:guildOrSlug/join-click", (c) => {
    const guildId = resolveGuildIdBySlugOrId(deps, c.req.param("guildOrSlug"));
    db.p2.bumpMetric(guildId, "join_clicks");
    return c.json({ ok: true });
  });
}
