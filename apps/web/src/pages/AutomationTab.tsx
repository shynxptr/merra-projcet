import { useState } from "react";
import { Plus, Trash2, Zap, Clock, MessageSquareText, Webhook, Copy, Play } from "lucide-react";
import type {
  CustomResponder,
  GuildConfig,
  IncomingWebhook,
  ScheduledPost,
} from "@merra/shared";
import { api, type DiscordMeta } from "../lib/api.js";
import { SubTabs } from "../components/SubTabs.js";

interface AutomationTabProps {
  config: GuildConfig;
  discordMeta: DiscordMeta;
  onChange: (next: GuildConfig) => void;
  onNotify: (msg: string) => void;
}

type AutoSubTab = "responders" | "schedules" | "webhooks" | "copywriting";

export function AutomationTab({ config, discordMeta, onChange, onNotify }: AutomationTabProps) {
  const [subTab, setSubTab] = useState<AutoSubTab>("responders");
  const templates = Object.values(config.templates);
  const responders = config.responders ?? [];
  const scheduledPosts = config.scheduledPosts ?? [];
  const webhooks = config.webhooks ?? [];
  const copywriting = config.copywriting ?? {
    moduleDisabled: "Module **{module}** is currently disabled in the dashboard.",
    genericError: "Something went wrong while processing that action.",
    noPermission: "You don't have permission to use this.",
    cooldownActive: "Please wait a moment before trying again.",
    welcomeTestSent: "Sent a live preview of your Welcome template!",
  };

  const addResponder = () => {
    const item: CustomResponder = {
      id: `resp-${Date.now().toString().slice(-5)}`,
      name: `Responder ${responders.length + 1}`,
      trigger: "!info",
      matchMode: "exact",
      templateId: templates[0]?.id || "welcome.join",
      enabled: true,
      replyToMessage: true,
      autoDeleteSeconds: 0,
      cooldownSeconds: 5,
      allowedChannelIds: [],
    };
    onChange({ ...config, responders: [...responders, item] });
  };

  const addSchedule = () => {
    const item: ScheduledPost = {
      id: `sched-${Date.now().toString().slice(-5)}`,
      name: `Auto-Post ${scheduledPosts.length + 1}`,
      templateId: templates[0]?.id || "welcome.join",
      channelId: discordMeta.channels[0]?.id || "",
      scheduleType: "interval",
      intervalMinutes: 1440,
      enabled: false,
      lastRunAt: null,
    };
    onChange({ ...config, scheduledPosts: [...scheduledPosts, item] });
  };

  const addWebhook = () => {
    const token =
      Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    const item: IncomingWebhook = {
      id: `wh-${Date.now().toString().slice(-5)}`,
      name: `Webhook ${webhooks.length + 1}`,
      token: token.slice(0, 24),
      templateId: templates[0]?.id || "welcome.join",
      channelId: discordMeta.channels[0]?.id || "",
      enabled: true,
    };
    onChange({ ...config, webhooks: [...webhooks, item] });
  };

  return (
    <div className="space-y-4">
      <SubTabs
        active={subTab}
        onChange={setSubTab}
        items={[
          {
            key: "responders",
            label: "Auto-Responders",
            badge: responders.length,
            icon: <Zap className="h-3.5 w-3.5" />,
          },
          {
            key: "schedules",
            label: "Scheduled Posts",
            badge: scheduledPosts.length,
            icon: <Clock className="h-3.5 w-3.5" />,
          },
          {
            key: "webhooks",
            label: "Webhook Bridge",
            badge: webhooks.length,
            icon: <Webhook className="h-3.5 w-3.5" />,
          },
          {
            key: "copywriting",
            label: "Bot Copywriting",
            icon: <MessageSquareText className="h-3.5 w-3.5" />,
          },
        ]}
      />

      {/* Tab 1: Auto-Responders */}
      {subTab === "responders" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">No-Code Keyword Auto-Responders</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Trigger any custom Components V2 / Embed template when members type a keyword.
              </p>
            </div>
            <button
              type="button"
              onClick={addResponder}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" /> Add Responder
            </button>
          </div>

          {responders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-zinc-500">
              No custom responders yet. Click <strong>Add Responder</strong> to bind a keyword to any template.
            </p>
          ) : (
            <div className="space-y-2.5">
              {responders.map((r, idx) => (
                <div
                  key={r.id}
                  className="grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.07] bg-[#0d0e12] p-3.5 md:grid-cols-12"
                >
                  <input
                    type="text"
                    value={r.trigger}
                    placeholder="Trigger (e.g. !rules)"
                    onChange={(e) => {
                      const next = [...responders];
                      next[idx] = { ...r, trigger: e.target.value };
                      onChange({ ...config, responders: next });
                    }}
                    className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2.5 py-1.5 font-mono text-xs text-white md:col-span-3"
                  />
                  <select
                    value={r.matchMode}
                    onChange={(e) => {
                      const next = [...responders];
                      next[idx] = { ...r, matchMode: e.target.value as CustomResponder["matchMode"] };
                      onChange({ ...config, responders: next });
                    }}
                    className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-xs text-zinc-200 md:col-span-2"
                  >
                    <option value="exact">Exact Match</option>
                    <option value="starts_with">Starts With</option>
                    <option value="contains">Contains</option>
                  </select>
                  <select
                    value={r.templateId}
                    onChange={(e) => {
                      const next = [...responders];
                      next[idx] = { ...r, templateId: e.target.value };
                      onChange({ ...config, responders: next });
                    }}
                    className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2.5 py-1.5 text-xs text-white md:col-span-4"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between gap-2 md:col-span-3">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        checked={r.enabled}
                        onChange={(e) => {
                          const next = [...responders];
                          next[idx] = { ...r, enabled: e.target.checked };
                          onChange({ ...config, responders: next });
                        }}
                      />
                      Active
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...config,
                          responders: responders.filter((x) => x.id !== r.id),
                        })
                      }
                      className="rounded-lg border border-white/[0.08] p-1.5 text-zinc-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Row 2: Cooldown, Auto-Delete & Allowed Channel Filter */}
                  <div className="grid grid-cols-1 gap-2 border-t border-white/[0.06] pt-2 sm:grid-cols-3 md:col-span-12">
                    <label className="flex items-center gap-2 text-[11px] text-zinc-400">
                      <span>Cooldown (s)</span>
                      <input
                        type="number"
                        min={0}
                        value={r.cooldownSeconds ?? 5}
                        onChange={(e) => {
                          const next = [...responders];
                          next[idx] = { ...r, cooldownSeconds: Math.max(0, Number(e.target.value) || 0) };
                          onChange({ ...config, responders: next });
                        }}
                        className="w-16 rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1 text-xs text-white"
                      />
                    </label>
                    <label className="flex items-center gap-2 text-[11px] text-zinc-400">
                      <span>Auto-Delete (s, 0=off)</span>
                      <input
                        type="number"
                        min={0}
                        value={r.autoDeleteSeconds ?? 0}
                        onChange={(e) => {
                          const next = [...responders];
                          next[idx] = { ...r, autoDeleteSeconds: Math.max(0, Number(e.target.value) || 0) };
                          onChange({ ...config, responders: next });
                        }}
                        className="w-16 rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1 text-xs text-white"
                      />
                    </label>
                    <select
                      value={r.allowedChannelIds?.[0] ?? ""}
                      onChange={(e) => {
                        const next = [...responders];
                        next[idx] = {
                          ...r,
                          allowedChannelIds: e.target.value ? [e.target.value] : [],
                        };
                        onChange({ ...config, responders: next });
                      }}
                      className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300"
                    >
                      <option value="">All channels allowed</option>
                      {discordMeta.channels
                        .filter((c) => c.type !== 2)
                        .map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            Only in #{ch.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Scheduled Posts */}
      {subTab === "schedules" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">Scheduled Announcements & Auto-Post</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Automatically send any Components V2 / Embed template on a one-time date or recurring interval.
              </p>
            </div>
            <button
              type="button"
              onClick={addSchedule}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" /> New Schedule
            </button>
          </div>

          {scheduledPosts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-zinc-500">
              No scheduled posts configured yet.
            </p>
          ) : (
            <div className="space-y-3">
              {scheduledPosts.map((post, idx) => (
                <div
                  key={post.id}
                  className="grid grid-cols-1 gap-2.5 rounded-xl border border-white/[0.07] bg-[#0d0e12] p-3.5 md:grid-cols-12"
                >
                  <input
                    type="text"
                    value={post.name}
                    placeholder="Schedule Name"
                    onChange={(e) => {
                      const next = [...scheduledPosts];
                      next[idx] = { ...post, name: e.target.value };
                      onChange({ ...config, scheduledPosts: next });
                    }}
                    className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2.5 py-1.5 text-xs text-white md:col-span-3"
                  />
                  <select
                    value={post.templateId}
                    onChange={(e) => {
                      const next = [...scheduledPosts];
                      next[idx] = { ...post, templateId: e.target.value };
                      onChange({ ...config, scheduledPosts: next });
                    }}
                    className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-xs text-white md:col-span-3"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={post.channelId}
                    onChange={(e) => {
                      const next = [...scheduledPosts];
                      next[idx] = { ...post, channelId: e.target.value };
                      onChange({ ...config, scheduledPosts: next });
                    }}
                    className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-xs text-zinc-200 md:col-span-2"
                  >
                    <option value="">Channel...</option>
                    {discordMeta.channels.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        # {ch.name}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center gap-1.5 md:col-span-2">
                    <input
                      type="number"
                      min={5}
                      value={post.intervalMinutes}
                      title="Interval in minutes"
                      onChange={(e) => {
                        const next = [...scheduledPosts];
                        next[idx] = {
                          ...post,
                          scheduleType: "interval",
                          intervalMinutes: Math.max(5, Number(e.target.value) || 60),
                        };
                        onChange({ ...config, scheduledPosts: next });
                      }}
                      className="w-full rounded-lg border border-white/[0.08] bg-zinc-900 px-2 py-1.5 text-xs text-white"
                    />
                    <span className="text-[10px] text-zinc-500">min</span>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 md:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-zinc-300">
                      <input
                        type="checkbox"
                        checked={post.enabled}
                        onChange={(e) => {
                          const next = [...scheduledPosts];
                          next[idx] = { ...post, enabled: e.target.checked };
                          onChange({ ...config, scheduledPosts: next });
                        }}
                      />
                      On
                    </label>
                    <button
                      type="button"
                      disabled={!discordMeta.live || !post.channelId}
                      title="Run Now"
                      onClick={async () => {
                        try {
                          await api.saveConfig(config.guildId, config);
                          await api.runScheduledPostNow(config.guildId, post.id);
                          onNotify(`Sent "${post.name}" right now!`);
                        } catch (err) {
                          onNotify((err as Error).message);
                        }
                      }}
                      className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-1.5 text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40"
                    >
                      <Play className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...config,
                          scheduledPosts: scheduledPosts.filter((x) => x.id !== post.id),
                        })
                      }
                      className="rounded-lg border border-white/[0.08] p-1.5 text-zinc-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Incoming Webhook Bridge */}
      {subTab === "webhooks" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">
                Incoming Webhook Bridge (External JSON → Components V2)
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                POST JSON (e.g. Saweria, forms, GitHub) to a webhook URL below; keys like{" "}
                <code>{"{title}"}</code>, <code>{"{message}"}</code>, <code>{"{amount}"}</code>{" "}
                auto-fill your template.
              </p>
            </div>
            <button
              type="button"
              onClick={addWebhook}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" /> New Webhook
            </button>
          </div>

          {webhooks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-zinc-500">
              No incoming webhooks configured yet.
            </p>
          ) : (
            <div className="space-y-3">
              {webhooks.map((hook, idx) => {
                const url = `${window.location.origin}/api/webhooks/${config.guildId}/${hook.token}`;
                return (
                  <div
                    key={hook.id}
                    className="space-y-2.5 rounded-xl border border-white/[0.07] bg-[#0d0e12] p-3.5"
                  >
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-12">
                      <input
                        type="text"
                        value={hook.name}
                        onChange={(e) => {
                          const next = [...webhooks];
                          next[idx] = { ...hook, name: e.target.value };
                          onChange({ ...config, webhooks: next });
                        }}
                        className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2.5 py-1.5 text-xs text-white md:col-span-3"
                      />
                      <select
                        value={hook.templateId}
                        onChange={(e) => {
                          const next = [...webhooks];
                          next[idx] = { ...hook, templateId: e.target.value };
                          onChange({ ...config, webhooks: next });
                        }}
                        className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2.5 py-1.5 text-xs text-white md:col-span-4"
                      >
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={hook.channelId}
                        onChange={(e) => {
                          const next = [...webhooks];
                          next[idx] = { ...hook, channelId: e.target.value };
                          onChange({ ...config, webhooks: next });
                        }}
                        className="rounded-lg border border-white/[0.08] bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 md:col-span-3"
                      >
                        <option value="">Channel...</option>
                        {discordMeta.channels.map((ch) => (
                          <option key={ch.id} value={ch.id}>
                            # {ch.name}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center justify-between gap-2 md:col-span-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-300">
                          <input
                            type="checkbox"
                            checked={hook.enabled}
                            onChange={(e) => {
                              const next = [...webhooks];
                              next[idx] = { ...hook, enabled: e.target.checked };
                              onChange({ ...config, webhooks: next });
                            }}
                          />
                          On
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            onChange({
                              ...config,
                              webhooks: webhooks.filter((x) => x.id !== hook.id),
                            })
                          }
                          className="rounded-lg border border-white/[0.08] p-1.5 text-zinc-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-black/40 px-2.5 py-1.5">
                      <code className="truncate text-[11px] text-zinc-400">{url}</code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(url);
                          onNotify("Copied webhook URL!");
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-white/20"
                      >
                        <Copy className="h-3 w-3" /> Copy URL
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 3: Bot Copywriting (0% Hardcoded System Text) */}
      {subTab === "copywriting" && (
        <section className="studio-card space-y-4 rounded-2xl p-5">
          <div>
            <h2 className="text-sm font-bold text-white">Bot System Copywriting (Zero Hardcoded Text)</h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Customize every built-in bot response to match your server's exact language and tone.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(
              [
                ["moduleDisabled", "Module Disabled Message (supports {module})"],
                ["genericError", "Generic Error Message"],
                ["noPermission", "No Permission Message"],
                ["cooldownActive", "Cooldown Active Message"],
                ["welcomeTestSent", "Welcome Test Confirmation"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-zinc-400">{label}</span>
                <input
                  type="text"
                  value={copywriting[key]}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      copywriting: { ...copywriting, [key]: e.target.value },
                    })
                  }
                  className="rounded-xl border border-white/[0.08] bg-[#0d0e12] px-3 py-2 text-xs text-white outline-none focus:border-white/25"
                />
              </label>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
