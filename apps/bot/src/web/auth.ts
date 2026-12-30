import jwt from "jsonwebtoken";
import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import type { AppEnv } from "../config/env.js";
import type { MerraDatabase } from "../core/database.js";

export interface SessionUser {
  id: string;
  username: string;
  globalName?: string;
  avatarUrl?: string;
  role: "owner" | "admin" | "designer" | "member";
  managedGuildIds?: string[];
}

export const SESSION_COOKIE = "merra_session";

export function signSession(user: SessionUser, secret: string): string {
  return jwt.sign(user, secret, { expiresIn: "7d" });
}

export function verifySession(token: string, secret: string): SessionUser | null {
  try {
    return jwt.verify(token, secret) as SessionUser;
  } catch {
    return null;
  }
}

export function parseCookieHeader(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function getSessionFromCookieHeader(
  cookieHeader: string | undefined,
  env: AppEnv
): SessionUser | null {
  const token = parseCookieHeader(cookieHeader, SESSION_COOKIE);
  if (token) {
    const user = verifySession(token, env.jwtSecret);
    if (user) return user;
  }
  if (env.devBypassAuth) {
    return {
      id: "dev-owner",
      username: "Studio Owner",
      globalName: "Studio Owner (Dev)",
      role: "owner",
    };
  }
  return null;
}

export function getSessionFromContext(c: Context, env: AppEnv): SessionUser | null {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const user = verifySession(token, env.jwtSecret);
    if (user) return user;
  }

  if (env.devBypassAuth) {
    return {
      id: "dev-owner",
      username: "Studio Owner",
      globalName: "Studio Owner (Dev)",
      role: "owner",
    };
  }

  return null;
}

export function requireAuth(env: AppEnv): MiddlewareHandler {
  return async (c, next) => {
    const user = getSessionFromContext(c, env);
    if (!user) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    c.set("user", user);
    await next();
  };
}

export function resolveGuildRole(
  user: SessionUser,
  guildId: string,
  db: MerraDatabase
): SessionUser["role"] {
  if (user.role === "owner") return "owner";
  if (user.managedGuildIds?.includes(guildId)) return "admin";
  const cfg = db.getGuildConfig(guildId);
  const team = (cfg.teamAccess ?? []).find((t) => t.userId === user.id);
  if (team) return team.role;
  return "member";
}

/**
 * Multi-tenant SaaS guild isolation middleware.
 * Ensures a logged-in user can only access guilds they own, manage in Discord,
 * or are explicitly assigned to via teamAccess.
 */
export function requireGuildAccess(db: MerraDatabase): MiddlewareHandler {
  return async (c, next) => {
    const guildId = c.req.param("guildId");
    const user = c.get("user") as SessionUser | undefined;
    if (!user || !guildId) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const effectiveRole = resolveGuildRole(user, guildId, db);
    if (effectiveRole === "member") {
      return c.json({ error: "Forbidden — You do not have access to this server." }, 403);
    }
    c.set("user", { ...user, role: effectiveRole });
    await next();
  };
}

export function requireAdmin(): MiddlewareHandler {
  return async (c, next) => {
    const user = c.get("user") as SessionUser | undefined;
    if (!user || (user.role !== "owner" && user.role !== "admin")) {
      return c.json({ error: "Forbidden — Admin or Owner role required." }, 403);
    }
    await next();
  };
}

export function requireStaff(): MiddlewareHandler {
  return async (c, next) => {
    const user = c.get("user") as SessionUser | undefined;
    if (
      !user ||
      (user.role !== "owner" && user.role !== "admin" && user.role !== "designer")
    ) {
      return c.json({ error: "Forbidden — Staff, Designer, or Owner role required." }, 403);
    }
    await next();
  };
}
