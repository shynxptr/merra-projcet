import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { MessageFlags } from "discord.js";
import {
  GuildConfigSchema,
  createDefaultGuildConfig,
  createNeutralWelcomeCard,
  createNeutralWelcomeTemplate,
  getPlanLimits,
  interpolateTemplate,
} from "@merra/shared";
import { MerraDatabase } from "../src/core/database.js";
import { renderCard } from "../src/core/canvas-renderer.js";
import { buildMessagePayload } from "../src/core/message-renderer.js";
import { resolveGuildRole } from "../src/web/auth.js";

test("interpolateTemplate resolves variables and {random:...}", () => {
  const out = interpolateTemplate("Hello {user} at {server_name}!", {
    user: "@shynx",
    server_name: "Merra HQ",
  });
  assert.equal(out, "Hello @shynx at Merra HQ!");

  const randomized = interpolateTemplate("Status: {random:Alpha|Beta|Gamma}", {});
  assert.ok(["Status: Alpha", "Status: Beta", "Status: Gamma"].includes(randomized));
});

test("MerraDatabase CRUD, Snapshots, and Safe WAL Backup (VACUUM INTO)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-test-"));
  const db = new MerraDatabase(tmpDir);
  try {
    const cfg = db.getGuildConfig("guild-1", "Test Guild");
    assert.equal(cfg.brand.serverName, "Test Guild");

    cfg.brand.primaryColor = "#FF00AA";
    cfg.customVariables = { rules: "<#999>" };
    const saved = db.saveGuildConfig(cfg);
    assert.equal(GuildConfigSchema.parse(saved).brand.primaryColor, "#FF00AA");

    const snap = db.createSnapshot("snap-1", "guild-1", "Launch Theme", saved);
    assert.equal(snap.name, "Launch Theme");
    assert.equal(db.listSnapshots("guild-1").length, 1);

    const restored = db.getSnapshot("snap-1", "guild-1");
    assert.ok(restored);
    assert.equal(restored.config.customVariables.rules, "<#999>");

    const backupFile = path.join(tmpDir, "safe-backup.db");
    db.createSafeBackup(backupFile);
    assert.ok(fs.existsSync(backupFile));
    assert.ok(fs.statSync(backupFile).size > 4096);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("renderCard outputs valid PNG with Glass Box and Text Layers", async () => {
  const design = createNeutralWelcomeCard();
  design.glassBox.enabled = true;
  const rendered = await renderCard({
    design,
    variables: {
      display_name: "Merra Tester",
      username: "merra",
      server_name: "Project Merra",
      member_count: "42",
    },
    uploadsDir: os.tmpdir(),
    getAsset: () => null,
  });

  assert.equal(rendered.mimeType, "image/png");
  // Check PNG magic bytes: 89 50 4E 47
  assert.equal(rendered.buffer[0], 0x89);
  assert.equal(rendered.buffer[1], 0x50);
  assert.equal(rendered.buffer[2], 0x4e);
  assert.equal(rendered.buffer[3], 0x47);
});

test("buildMessagePayload renders Components V2 and Classic Embed with customVariables", async () => {
  const config = createDefaultGuildConfig("guild-2", "Merra SaaS");
  config.customVariables = { tagline_var: "Zero Hardcode" };

  const tpl = createNeutralWelcomeTemplate();
  tpl.blocks.push({ id: "blk-custom", type: "text", content: "Tag: {tagline_var}" });

  const v2 = await buildMessagePayload({
    template: tpl,
    config,
    variables: { user: "@tester", server_name: "Merra SaaS", member_count: "100" },
    uploadsDir: os.tmpdir(),
    getAsset: () => null,
  });
  assert.equal(v2.flags, MessageFlags.IsComponentsV2);
  assert.ok(Array.isArray(v2.components) && v2.components.length === 1);

  const embedTpl = { ...tpl, mode: "embed" as const };
  const embedPayload = await buildMessagePayload({
    template: embedTpl,
    config,
    variables: { user: "@tester", server_name: "Merra SaaS", member_count: "100" },
    uploadsDir: os.tmpdir(),
    getAsset: () => null,
  });
  assert.ok(Array.isArray(embedPayload.embeds) && embedPayload.embeds.length === 1);
});

test("SaaS multi-tenant isolation, schema migrations, and plan limits", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "merra-saas-"));
  const db = new MerraDatabase(tmpDir);
  try {
    assert.equal(db.ping(), true);
    assert.ok(db.getSchemaVersion() >= 2);

    const guildA = db.getGuildConfig("guild-A", "Server A");
    guildA.teamAccess = [{ userId: "designer-1", label: "Creative", role: "designer" }];
    db.saveGuildConfig(guildA);
    db.getGuildConfig("guild-B", "Server B");

    const adminOfA = {
      id: "admin-a",
      username: "adminA",
      role: "admin" as const,
      managedGuildIds: ["guild-A"],
    };
    assert.equal(resolveGuildRole(adminOfA, "guild-A", db), "admin");
    assert.equal(resolveGuildRole(adminOfA, "guild-B", db), "member");

    const designerOfA = {
      id: "designer-1",
      username: "creative",
      role: "member" as const,
      managedGuildIds: [],
    };
    assert.equal(resolveGuildRole(designerOfA, "guild-A", db), "designer");
    assert.equal(resolveGuildRole(designerOfA, "guild-B", db), "member");

    assert.equal(getPlanLimits("free").maxAssets, 25);
    assert.equal(getPlanLimits("unlimited").maxAssets, Number.MAX_SAFE_INTEGER);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
