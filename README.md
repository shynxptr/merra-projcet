# Project Merra

**Zero-Hardcode All-in-One Discord Bot Engine & Visual Companion Studio**

Built with **TypeScript + Node.js 22+ (`node:sqlite`) + `discord.js` v14 (Components V2) + Hono + Socket.IO + `@napi-rs/canvas` + React/Vite/Tailwind**.

## Highlights
- **100% Zero-Hardcode:** No locked themes, no hardcoded colors, no hardcoded emoji IDs.
- **Asset & Emoji Studio:** Upload custom PNG, animated GIF, or WebP banners/backgrounds/icons and optionally auto-register them as Discord Application Emojis.
- **Visual Card & Banner Composer:** Customize solid/gradient or uploaded PNG/GIF backgrounds, avatar ring/glow, badge pills, and unlimited text layers with `{variables}` and live preview.
- **Components V2 & Embed Builder:** Live Discord preview with real-time Color Pickers, block reordering, buttons, dropdowns, and **In-Place Panel Sync** (`edit` mounted Discord panels directly from the web).
- **Ultra-Lightweight Single Process:** Built-in `node:sqlite`, Hono API, Socket.IO, and static Vite web build served from 1 Node.js process.

## Quick Start
1. Copy `.env.example` to `.env` (already created for local dev).
2. Optional: Add `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, and `DISCORD_CLIENT_SECRET` in `.env` to connect your live Discord bot (without a token, Project Merra runs in **Studio-Only Mode** so you can customize everything first).
3. Build & run:
```bash
npm run build
npm start
```
4. Open `http://localhost:3000` in your browser!

For frontend hot-reload during development:
```bash
npm run dev      # Terminal 1: Bot + Hono API (:3000)
npm run dev:web  # Terminal 2: Vite dev server (:5173)
```
