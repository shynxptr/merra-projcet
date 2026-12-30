import { deleteCookie, setCookie } from "hono/cookie";
import { ALL_EMOJI_SLOTS, MODULE_CATALOG } from "@merra/shared";
import {
  SESSION_COOKIE,
  getSessionFromContext,
  signSession,
  type SessionUser,
} from "../auth.js";
import { rateLimit } from "../security.js";
import type { AppHono, RouteDeps } from "./types.js";

export function registerAuthAndStatusRoutes(app: AppHono, deps: RouteDeps): void {
  const { env, db, bot, isHttps } = deps;
  const authLimiter = rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "auth" });

  // Lightweight public healthcheck for UptimeRobot, Docker, Cloudflare, Nginx
  app.get("/api/health", (c) => {
    const dbOk = db.ping();
    return c.json(
      {
        ok: dbOk,
        service: "project-merra",
        uptimeSeconds: Math.floor(process.uptime()),
        dbOk,
        schemaVersion: db.getSchemaVersion(),
        botOnline: bot.isOnline,
      },
      dbOk ? 200 : 503
    );
  });

  app.get("/api/status", (c) => {
    const mem = process.memoryUsage();
    return c.json({
      name: "Project Merra",
      botOnline: bot.isOnline,
      botTag: bot.client.user?.tag ?? null,
      pingMs: bot.isOnline ? Math.round(bot.client.ws.ping) : null,
      guildCount: bot.isOnline ? bot.client.guilds.cache.size : 0,
      memoryMb: Math.round(mem.rss / 1024 / 1024),
      uptimeSeconds: Math.floor(process.uptime()),
      oauthConfigured: Boolean(env.discordClientId && env.discordClientSecret),
      devBypassAuth: env.devBypassAuth,
      catalog: MODULE_CATALOG,
      emojiSlots: ALL_EMOJI_SLOTS,
    });
  });

  app.get("/api/auth/me", (c) => {
    const user = getSessionFromContext(c, env);
    return c.json({ user });
  });

  app.get("/api/auth/login", authLimiter, (c) => {
    if (!env.discordClientId || !env.discordClientSecret) {
      return c.json(
        { error: "Discord OAuth2 is not configured in .env (DISCORD_CLIENT_ID / SECRET)." },
        400
      );
    }
    const redirectUri = encodeURIComponent(`${env.publicUrl}/api/auth/callback`);
    const url = `https://discord.com/oauth2/authorize?client_id=${env.discordClientId}&response_type=code&redirect_uri=${redirectUri}&scope=identify%20guilds`;
    return c.redirect(url);
  });

  app.get("/api/auth/callback", authLimiter, async (c) => {
    const code = c.req.query("code");
    if (!code) return c.redirect("/");

    const body = new URLSearchParams({
      client_id: env.discordClientId,
      client_secret: env.discordClientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: `${env.publicUrl}/api/auth/callback`,
    });

    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!tokenRes.ok) return c.redirect("/?auth=failed");
    const tokenData = (await tokenRes.json()) as { access_token: string };

    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) return c.redirect("/?auth=failed");
    const dUser = (await userRes.json()) as {
      id: string;
      username: string;
      global_name?: string;
      avatar?: string;
    };

    // Fetch user's managed Discord guilds (ADMINISTRATOR 0x8 or MANAGE_GUILD 0x20) for multi-tenant SaaS isolation
    let managedGuildIds: string[] = [];
    try {
      const gRes = await fetch("https://discord.com/api/users/@me/guilds", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (gRes.ok) {
        const userGuilds = (await gRes.json()) as Array<{ id: string; permissions: string }>;
        managedGuildIds = userGuilds
          .filter((g) => {
            const perms = BigInt(g.permissions || "0");
            return (perms & 0x8n) !== 0n || (perms & 0x20n) !== 0n;
          })
          .map((g) => g.id);
      }
    } catch {
      // ignore optional guilds fetch error
    }

    const isOwner = env.ownerIds.length === 0 || env.ownerIds.includes(dUser.id);
    const resolvedRole: SessionUser["role"] = isOwner
      ? "owner"
      : managedGuildIds.length > 0
        ? "admin"
        : "member";

    const sessionUser: SessionUser = {
      id: dUser.id,
      username: dUser.username,
      globalName: dUser.global_name,
      avatarUrl: dUser.avatar
        ? `https://cdn.discordapp.com/avatars/${dUser.id}/${dUser.avatar}.png`
        : undefined,
      role: resolvedRole,
      managedGuildIds,
    };

    const jwtToken = signSession(sessionUser, env.jwtSecret);
    setCookie(c, SESSION_COOKIE, jwtToken, {
      httpOnly: true,
      secure: isHttps,
      sameSite: "Lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return c.redirect("/");
  });

  app.post("/api/auth/logout", (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });
}
