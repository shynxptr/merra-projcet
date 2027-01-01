import fs from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { Server as SocketIOServer } from "socket.io";
import type { AppEnv } from "../config/env.js";
import type { MerraDatabase } from "../core/database.js";
import type { LiveEventBus } from "../core/event-bus.js";
import type { MerraBot } from "../core/client.js";
import { createLogger } from "../core/logger.js";
import { getSessionFromCookieHeader, requireAuth, requireGuildAccess, type SessionUser } from "./auth.js";
import { securityHeaders } from "./security.js";
import type { RouteDeps } from "./routes/types.js";
import { registerAuthAndStatusRoutes } from "./routes/auth.routes.js";
import { registerWebhookRoutes } from "./routes/webhooks.routes.js";
import { registerConfigRoutes } from "./routes/config.routes.js";
import { registerAssetRoutes } from "./routes/assets.routes.js";
import { registerPanelRoutes } from "./routes/panels.routes.js";
import { registerOpsRoutes } from "./routes/ops.routes.js";
import {
  registerWave2AAdminRoutes,
  registerWave2AMemberRoutes,
  registerWave2APublicRoutes,
} from "./routes/wave2a.routes.js";
import { registerWave2BMemberRoutes } from "./routes/wave2b.routes.js";
import { registerWave2CAdminRoutes, registerWave2CMemberRoutes } from "./routes/wave2c.routes.js";
import { registerWave2DAdminRoutes } from "./routes/wave2d.routes.js";
import { registerPublicSiteRoutes, resolveGuildIdBySlugOrId } from "./routes/public.routes.js";
import { registerWave3AAdminRoutes, registerWave3AMemberRoutes } from "./routes/wave3a.routes.js";
import { registerWave3BMemberRoutes, registerWave3BPublicRoutes } from "./routes/wave3b.routes.js";
import { registerWave3CMemberRoutes } from "./routes/wave3c.routes.js";
import { registerWave4AAdminRoutes, registerWave4APublicRoutes } from "./routes/wave4a.routes.js";
import { registerWave4OpsAdminRoutes } from "./routes/wave4ops.routes.js";

export interface WebServerHandle {
  io: SocketIOServer;
  broadcastConfigUpdate: (guildId: string) => void;
  close: () => Promise<void>;
}

export function startWebServer(opts: {
  env: AppEnv;
  db: MerraDatabase;
  bot: MerraBot;
  eventsBus: LiveEventBus;
}): WebServerHandle {
  const { env, db, bot, eventsBus } = opts;
  const logger = createLogger("Web");
  fs.mkdirSync(env.uploadsDir, { recursive: true });

  if (env.devBypassAuth) {
    logger.warn(
      "SECURITY: DEV_BYPASS_AUTH=true is enabled. Set DEV_BYPASS_AUTH=false before deploying to a public VPS!"
    );
  }
  if (env.jwtSecret === "project-merra-dev-secret-change-me" || env.jwtSecret.length < 16) {
    logger.warn("SECURITY: Change JWT_SECRET in .env to a strong random string before production.");
  }

  let io: SocketIOServer | null = null;
  const deps: RouteDeps = {
    env,
    db,
    bot,
    eventsBus,
    getIo: () => io,
    logger,
    isHttps: env.publicUrl.startsWith("https://"),
  };

  const app = new Hono<{ Variables: { user: SessionUser } }>();
  app.use("*", securityHeaders());

  app.onError((err, c) => {
    logger.error(`HTTP error on ${c.req.method} ${c.req.path}:`, err);
    return c.json({ error: err.message || "Internal server error" }, 500);
  });

  app.use(
    "/api/*",
    cors({
      origin: [env.corsOrigin, env.publicUrl],
      credentials: true,
    })
  );

  // Serve uploaded PNG/GIF/WebP/Font assets (async + ETag cached)
  app.get("/uploads/:filename", async (c) => {
    const safeName = path.basename(c.req.param("filename"));
    const fullPath = path.join(env.uploadsDir, safeName);
    try {
      const stat = await fs.promises.stat(fullPath);
      const etag = `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
      if (c.req.header("if-none-match") === etag) return c.body(null, 304);
      const ext = path.extname(safeName).toLowerCase();
      const mime =
        ext === ".gif"
          ? "image/gif"
          : ext === ".webp"
            ? "image/webp"
            : ext === ".jpg" || ext === ".jpeg"
              ? "image/jpeg"
              : "image/png";
      const buf = await fs.promises.readFile(fullPath);
      return c.body(new Uint8Array(buf), 200, {
        "Content-Type": mime,
        "Cache-Control": "public, max-age=86400",
        ETag: etag,
      });
    } catch {
      return c.notFound();
    }
  });

  // Public routes (status, OAuth2, token-authenticated incoming webhooks)
  registerAuthAndStatusRoutes(app, deps);
  registerWebhookRoutes(app, deps);

  // Public Visitor API (no login required)
  const publicApi = new Hono<{ Variables: { user: SessionUser } }>();
  registerWave2APublicRoutes(publicApi, deps);
  registerPublicSiteRoutes(publicApi, deps);
  registerWave3BPublicRoutes(publicApi, deps);
  registerWave4APublicRoutes(publicApi, deps);
  app.route("/api/public", publicApi);

  // Member Portal API (logged-in members, does not require admin guild access)
  const memberApi = new Hono<{ Variables: { user: SessionUser } }>();
  memberApi.use("*", requireAuth(env));
  registerWave2AMemberRoutes(memberApi, deps);
  registerWave2BMemberRoutes(memberApi, deps);
  registerWave2CMemberRoutes(memberApi, deps);
  registerWave3AMemberRoutes(memberApi, deps);
  registerWave3BMemberRoutes(memberApi, deps);
  registerWave3CMemberRoutes(memberApi, deps);
  app.route("/api/member", memberApi);

  // Authenticated Admin Studio API routes
  const api = new Hono<{ Variables: { user: SessionUser } }>();
  api.use("*", requireAuth(env));
  api.use("/guilds/:guildId/*", requireGuildAccess(db));
  registerConfigRoutes(api, deps);
  registerAssetRoutes(api, deps);
  registerPanelRoutes(api, deps);
  registerOpsRoutes(api, deps);
  registerWave2AAdminRoutes(api, deps);
  registerWave2CAdminRoutes(api, deps);
  registerWave2DAdminRoutes(api, deps);
  registerWave3AAdminRoutes(api, deps);
  registerWave4AAdminRoutes(api, deps);
  registerWave4OpsAdminRoutes(api, deps);
  app.route("/api", api);

  // Serve built React static bundle in production (0 MB extra server!) + OpenGraph meta injection
  if (fs.existsSync(env.webDistDir)) {
    const staticRoot = path.relative(process.cwd(), env.webDistDir).replace(/\\/g, "/");
    app.use("/*", serveStatic({ root: staticRoot }));
    app.get("*", (c) => {
      const indexPath = path.join(env.webDistDir, "index.html");
      if (fs.existsSync(indexPath)) {
        let html = fs.readFileSync(indexPath, "utf8");
        const reqPath = c.req.path;
        if (reqPath.startsWith("/s/")) {
          const slug = reqPath.slice(3).split("/")[0];
          const gid = resolveGuildIdBySlugOrId(deps, slug);
          const cfg = db.getGuildConfig(gid);
          const title = `${cfg.brand.serverName} — Community Hub`;
          const desc = (cfg.phase2.publicSite.heroDescription || "Komunitas Discord ramah & aktif.").replace(/"/g, "&quot;");
          const og = `<meta property="og:title" content="${title.replace(/"/g, "&quot;")}"/><meta property="og:description" content="${desc}"/><meta property="og:image" content="${env.publicUrl.replace(/\/$/, "")}/api/public/${encodeURIComponent(slug)}/widget.png"/>`;
          html = html.replace("</head>", `${og}</head>`);
        }
        return c.html(html);
      }
      return c.notFound();
    });
  }

  const httpServer = serve({ fetch: app.fetch, port: env.port }, (info) => {
    logger.info(`Project Merra Studio & API listening on http://localhost:${info.port}`);
  });

  io = new SocketIOServer(httpServer as any, {
    cors: { origin: [env.corsOrigin, env.publicUrl], credentials: true },
  });

  io.use((socket, next) => {
    const user = getSessionFromCookieHeader(socket.handshake.headers.cookie, env);
    if (!user) return next(new Error("Unauthorized WebSocket connection"));
    socket.data.user = user;
    next();
  });

  io.on("connection", (socket) => {
    socket.on("guild:join", (guildId: string) => {
      if (typeof guildId === "string" && guildId.length > 0 && guildId.length <= 64) {
        socket.join(`guild:${guildId}`);
      }
    });
  });

  eventsBus.setListener((entry) => {
    io?.to(`guild:${entry.guildId}`).emit("event:log", entry);
  });

  return {
    io,
    broadcastConfigUpdate: (guildId: string) => {
      const cfg = db.getGuildConfig(guildId);
      io?.to(`guild:${guildId}`).emit("config:updated", cfg);
    },
    close: async () => {
      io?.close();
      httpServer.close();
    },
  };
}
