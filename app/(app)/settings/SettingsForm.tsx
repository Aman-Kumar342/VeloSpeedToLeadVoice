"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  CalendarCheck,
  Mic,
  Phone,
  Zap,
  Code2,
  ExternalLink,
  MessageSquare,
  Plug,
  Play,
  Pause,
  CheckCircle2,
  Circle,
  ChevronDown,
} from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { LoadingButton } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/Toast";
import { updateOrgSettings, provisionVoiceAgent } from "@/app/actions";

type TabKey = "business" | "calling" | "channels" | "widget" | "connections";

const TABS: { key: TabKey; label: string }[] = [
  { key: "business", label: "Business" },
  { key: "calling", label: "Calling & Voice" },
  { key: "channels", label: "Channels" },
  { key: "widget", label: "Widget" },
  { key: "connections", label: "Connections" },
];

export interface VoiceOption {
  id: string;
  name: string;
  desc: string;
  preview?: string;
}

export interface EventOption {
  id: number;
  title: string;
  length?: number;
}

export interface SettingsFormProps {
  org: {
    id: string;
    slug: string;
    business_name: string;
    name: string;
    timezone: string;
    default_vertical: string;
    dry_run: boolean;
    enforce_call_window: boolean;
    call_window_start: string;
    call_window_end: string;
    elevenlabs_voice_id: string;
    elevenlabs_phone_number_id: string;
    default_agent_id: string;
    default_cal_event_type_id: number | null;
    sms_enabled: boolean;
    email_enabled: boolean;
    from_email: string | null;
    widget_agent_name: string | null;
    widget_avatar_url: string | null;
    widget_greeting: string | null;
  };
  voices: VoiceOption[];
  events: EventOption[];
  timezones: string[];
  verticals: { key: string; displayName: string }[];
  base: string;
  hasCalKey: boolean;
  calConnected: boolean;
  agentConnected: boolean;
  voiceSet: boolean;
  selectedVoiceName: string;
  selectedEventTitle: string | null;
}

export function SettingsForm(props: SettingsFormProps) {
  const {
    org,
    voices,
    events,
    timezones,
    verticals,
    base,
    hasCalKey,
    calConnected,
    agentConnected,
    voiceSet,
    selectedVoiceName,
    selectedEventTitle,
  } = props;

  const toast = useToast();
  const [tab, setTab] = useState<TabKey>("business");
  const [testMode, setTestMode] = useState(org.dry_run);
  const [voiceId, setVoiceId] = useState(org.elevenlabs_voice_id || voices[0]?.id || "");
  const [confirmOff, setConfirmOff] = useState(false);
  const [saving, setSaving] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mainFormRef = useRef<HTMLFormElement>(null);

  const voiceInList = voices.some((v) => v.id === org.elevenlabs_voice_id);

  const embedSnippet = `<script src="${base}/widget.js" data-org="${org.slug}" defer></script>`;

  const connections = [
    { label: "Public lead form", url: `${base}/f/${org.slug}` },
    { label: "Typeform webhook", url: `${base}/api/webhooks/typeform?org=${org.slug}` },
    { label: "Tool: check availability", url: `${base}/api/tools/check-availability` },
    { label: "Tool: book appointment", url: `${base}/api/tools/book-appointment` },
    { label: "Post-call webhook", url: `${base}/api/webhooks/elevenlabs/post-call` },
  ];

  const checklist: { ok: boolean; label: string; cta?: { label: string; tab: TabKey } }[] = [
    { ok: org.business_name.trim().length > 0, label: "Business named", cta: { label: "Edit", tab: "business" } },
    { ok: voiceSet, label: "Voice chosen", cta: { label: "Choose", tab: "calling" } },
    { ok: calConnected, label: "Calendar connected", cta: { label: "Connect", tab: "calling" } },
    { ok: agentConnected, label: "Agent ready to call", cta: { label: "Set up", tab: "connections" } },
    { ok: !org.dry_run, label: "Live calls on", cta: { label: "Turn on", tab: "calling" } },
  ];
  const doneCount = checklist.filter((c) => c.ok).length;

  function playSample(v: VoiceOption) {
    if (!v.preview) return;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (playing === v.id) {
      setPlaying(null);
      return;
    }
    const audio = new Audio(v.preview);
    audio.onended = () => setPlaying(null);
    audio.onerror = () => setPlaying(null);
    audioRef.current = audio;
    setPlaying(v.id);
    void audio.play().catch(() => setPlaying(null));
  }

  function saveMain() {
    setSaving(true);
    mainFormRef.current?.requestSubmit();
    // The server action revalidates + the page re-renders; surface optimistic feedback.
    toast({ type: "success", message: "Settings saved" });
  }

  function onTestToggle(checked: boolean) {
    if (!checked && testMode) {
      // Turning test mode OFF → live calls. Confirm first.
      setConfirmOff(true);
      return;
    }
    setTestMode(checked);
  }

  return (
    <div>
      {/* ---------- Tabs ---------- */}
      <div className="seg-tabs" role="tablist" aria-label="Settings sections" style={{ marginBottom: 16 }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`seg-tab focus-ring${tab === t.key ? " active" : ""}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="grid" style={{ gridTemplateColumns: "minmax(0,1.7fr) minmax(0,1fr)" }}>
        {/* ---------- LEFT: the form ---------- */}
        <div className="stack" style={{ gap: 16 }}>
          {/* ===== Test Mode — first-class, always visible ===== */}
          <Card className="card-pad">
            <div className="row-between" style={{ alignItems: "flex-start" }}>
              <div className="row gap-8" style={{ alignItems: "flex-start" }}>
                <span
                  className="dot"
                  style={{
                    marginTop: 5,
                    background: testMode ? "var(--red)" : "var(--positive)",
                    boxShadow: `0 0 0 3px ${testMode ? "var(--red-soft)" : "var(--positive-soft)"}`,
                  }}
                />
                <div>
                  <div className="section-title" style={{ marginBottom: 2 }}>
                    {testMode ? "Test mode is ON" : "Live calls are ON"}
                  </div>
                  <p className="text-muted" style={{ fontSize: 12.5, margin: 0, maxWidth: 380 }}>
                    {testMode
                      ? "Calls are simulated — no dialing, no spend. Turn off to place real calls to leads."
                      : "New leads are dialed for real. Turn on Test mode to simulate calls without spend."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={testMode}
                aria-label="Test mode"
                onClick={() => onTestToggle(!testMode)}
                className="focus-ring"
                style={{
                  flexShrink: 0,
                  width: 40,
                  height: 23,
                  borderRadius: 99,
                  border: "1px solid var(--border-strong)",
                  background: testMode ? "var(--red)" : "var(--positive)",
                  position: "relative",
                  cursor: "pointer",
                  transition: "background var(--duration-base) var(--ease)",
                }}
              >
                <span
                  aria-hidden
                  style={{
                    position: "absolute",
                    top: 2,
                    left: testMode ? 2 : 19,
                    width: 17,
                    height: 17,
                    borderRadius: "50%",
                    background: "#fff",
                    boxShadow: "var(--shadow-sm)",
                    transition: "left var(--duration-base) var(--ease)",
                  }}
                />
              </button>
            </div>

            {testMode !== org.dry_run && !confirmOff && (
              <div
                className="row-between fade-up"
                style={{
                  marginTop: 12,
                  padding: "9px 12px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--amber-soft)",
                  fontSize: 12.5,
                }}
              >
                <span style={{ color: "var(--amber)", fontWeight: 600 }}>Unsaved change</span>
                <LoadingButton
                  type="button"
                  variant="accent"
                  loading={saving}
                  className="btn-sm focus-ring"
                  onClick={saveMain}
                >
                  Save mode
                </LoadingButton>
              </div>
            )}

            {confirmOff && (
              <div
                className="fade-up"
                style={{
                  marginTop: 12,
                  padding: "12px 14px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--red-soft)",
                  border: "1px solid var(--red)",
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--red)", marginBottom: 4 }}>
                  Turn off Test mode?
                </div>
                <p className="text-muted" style={{ fontSize: 12.5, margin: "0 0 10px" }}>
                  Velo will place real phone calls to every new lead. Make sure your voice and
                  calendar are set.
                </p>
                <div className="row gap-8">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      setTestMode(false);
                      setConfirmOff(false);
                    }}
                  >
                    Go live
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm focus-ring" onClick={() => setConfirmOff(false)}>
                    Keep test mode
                  </button>
                </div>
              </div>
            )}

            {!testMode && agentConnected && (
              <form action={provisionVoiceAgent} style={{ marginTop: 12 }}>
                <button type="submit" className="btn btn-ghost btn-sm focus-ring">
                  <Phone size={14} /> Place a test call
                </button>
                <span className="hint" style={{ display: "inline-block", marginLeft: 10 }}>
                  Rebuilds + verifies the agent end-to-end.
                </span>
              </form>
            )}
          </Card>

          {/* ===== Main settings form (Business / Calling / Channels) ===== */}
          <Card className="card-pad">
            <form ref={mainFormRef} action={updateOrgSettings}>
              <input type="hidden" name="org_id" defaultValue={org.id} />
              <input type="hidden" name="form_section" value="main" />
              {/* keep test-mode + voice in sync with this form regardless of active tab */}
              {testMode && <input type="hidden" name="dry_run" value="on" />}
              <input type="hidden" name="elevenlabs_voice_id" value={voiceId} />
              {/* preserve agent + number ids (main section overwrites these) so a save never clobbers them */}
              <input type="hidden" name="default_agent_id" defaultValue={org.default_agent_id} />
              <input type="hidden" name="elevenlabs_phone_number_id" defaultValue={org.elevenlabs_phone_number_id} />

              {/* ---- BUSINESS ---- */}
              <div hidden={tab !== "business"}>
                <SectionHead icon={<Zap size={15} />} title="Business" />
                <div className="field">
                  <div className="label">Business name</div>
                  <input className="input focus-ring" name="business_name" defaultValue={org.business_name} />
                  <span className="hint">Shown on your public form and used by the agent on calls.</span>
                </div>
                <div className="row gap-12">
                  <div className="field" style={{ flex: 1 }}>
                    <div className="label">Timezone</div>
                    <select className="select focus-ring" name="timezone" defaultValue={org.timezone}>
                      {timezones.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <div className="label">Industry</div>
                    <select className="select focus-ring" name="default_vertical" defaultValue={org.default_vertical}>
                      {verticals.map((v) => (
                        <option key={v.key} value={v.key}>
                          {v.displayName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="hint">Timezone sets booking times + the phone region (e.g. Asia/Kolkata → +91).</p>
              </div>

              {/* ---- CALLING & VOICE ---- */}
              <div hidden={tab !== "calling"}>
                <SectionHead icon={<CalendarCheck size={15} />} title="Booking" accent />
                <div className="field">
                  <div className="label">Meeting to book on calls</div>
                  {events.length > 0 ? (
                    <select
                      className="select focus-ring"
                      name="default_cal_event_type_id"
                      defaultValue={String(org.default_cal_event_type_id ?? "")}
                    >
                      <option value="">— Choose a Cal.com event —</option>
                      {events.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.title}
                          {e.length ? ` · ${e.length} min` : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <input
                        className="input focus-ring"
                        name="default_cal_event_type_id"
                        type="number"
                        defaultValue={org.default_cal_event_type_id ?? ""}
                        placeholder="Cal.com event type id"
                      />
                      <p className="hint">
                        {hasCalKey
                          ? "No events found on your Cal.com account — create one, or paste its id."
                          : "Add CAL_API_KEY to pick your meeting from a dropdown instead of an id."}
                      </p>
                    </>
                  )}
                  <p className="hint">The appointment the agent books — e.g. a free inspection or consult.</p>
                </div>

                <div className="divider" style={{ margin: "18px 0" }} />

                <SectionHead icon={<Mic size={15} />} title="Voice" />
                <div className="stack" style={{ gap: 8 }}>
                  {!voiceInList && voiceSet && (
                    <div
                      style={{
                        padding: "9px 12px",
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid var(--accent-line)",
                        background: "var(--accent-soft)",
                        fontSize: 12.5,
                        color: "var(--accent-strong)",
                      }}
                    >
                      Using a custom voice ({org.elevenlabs_voice_id}). Pick one below to change it.
                    </div>
                  )}
                  {voices.map((v) => {
                    const active = v.id === voiceId;
                    const isPlaying = playing === v.id;
                    return (
                      <div
                        key={v.id}
                        role="radio"
                        aria-checked={active}
                        tabIndex={0}
                        onClick={() => setVoiceId(v.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setVoiceId(v.id);
                          }
                        }}
                        className="focus-ring"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          padding: "10px 13px",
                          borderRadius: "var(--radius-sm)",
                          border: `1px solid ${active ? "var(--accent-line)" : "var(--border)"}`,
                          background: active ? "var(--accent-soft)" : "var(--surface)",
                          cursor: "pointer",
                        }}
                      >
                        <span
                          style={{
                            width: 16,
                            height: 16,
                            borderRadius: "50%",
                            flexShrink: 0,
                            border: `2px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
                            display: "grid",
                            placeItems: "center",
                          }}
                        >
                          {active && (
                            <span
                              style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--accent)" }}
                            />
                          )}
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{v.name}</div>
                          <div className="text-muted" style={{ fontSize: 12 }}>
                            {v.desc}
                          </div>
                        </div>
                        {v.preview && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon focus-ring"
                            aria-label={isPlaying ? `Stop ${v.name} sample` : `Play ${v.name} sample`}
                            onClick={(e) => {
                              e.stopPropagation();
                              playSample(v);
                            }}
                          >
                            {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="hint" style={{ marginTop: 8 }}>
                  Natural US voices. Calls use the low-latency Flash model automatically.
                </p>

                <div className="divider" style={{ margin: "18px 0" }} />

                <SectionHead icon={<Phone size={15} />} title="Call hours" />
                <label className="checkrow">
                  <input type="checkbox" name="enforce_call_window" defaultChecked={org.enforce_call_window} />
                  <span>Only call within set hours (leave off to call leads 24/7)</span>
                </label>
                <div className="row gap-12" style={{ marginTop: 8 }}>
                  <div className="field" style={{ flex: 1 }}>
                    <div className="label">Hours start</div>
                    <input className="input focus-ring" type="time" name="call_window_start" defaultValue={org.call_window_start} />
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <div className="label">Hours end</div>
                    <input className="input focus-ring" type="time" name="call_window_end" defaultValue={org.call_window_end} />
                  </div>
                </div>
              </div>

              {/* Sticky save footer — only for the form-backed tabs */}
              {(tab === "business" || tab === "calling") && (
                <div className="row gap-8" style={{ marginTop: 20 }}>
                  <LoadingButton type="button" variant="accent" loading={saving} onClick={saveMain} className="focus-ring">
                    Save settings
                  </LoadingButton>
                </div>
              )}
            </form>
          </Card>

          {/* ---- CHANNELS (status view) ---- */}
          {tab === "channels" && (
            <Card className="card-pad fade-up">
              <SectionHead icon={<MessageSquare size={15} />} title="Follow-up channels" accent />
              <p className="text-muted" style={{ fontSize: 12.5, margin: "0 0 14px" }}>
                Beyond the call, Velo keeps leads warm by text and email. Current configuration:
              </p>
              <div
                className="stack"
                style={{ gap: 0, border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", overflow: "hidden" }}
              >
                <ChannelStatusRow
                  label="SMS"
                  desc="Text leads who miss the call or ask to be reached by text."
                  on={org.sms_enabled}
                />
                <ChannelStatusRow
                  label="Email"
                  desc="Send a recap + booking link after the conversation."
                  on={org.email_enabled}
                />
                <ChannelStatusRow
                  label="From email"
                  desc={org.from_email ? org.from_email : "Not set — uses the platform default."}
                  on={Boolean(org.from_email)}
                  last
                />
              </div>
              <p className="hint" style={{ marginTop: 12 }}>
                Channel availability follows your plan. Contact support to enable SMS or a custom from-address.
              </p>
            </Card>
          )}

          {/* ---- WIDGET (separate form) ---- */}
          {tab === "widget" && (
            <Card className="card-pad fade-up">
              <div className="row-between" style={{ marginBottom: 14 }}>
                <SectionHead icon={<Code2 size={15} />} title="Website widget" accent inline />
                <a
                  className="btn btn-ghost btn-sm focus-ring"
                  href={`/embed/${org.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} /> Open preview
                </a>
              </div>

              <div className="field">
                <div className="label">Embed snippet</div>
                <div
                  className="mono"
                  style={{
                    fontSize: 12,
                    wordBreak: "break-all",
                    background: "var(--surface-3)",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius-sm)",
                    padding: "10px 12px",
                    color: "var(--text)",
                    userSelect: "all",
                    cursor: "text",
                  }}
                >
                  {embedSnippet}
                </div>
                <p className="hint">Paste this once before the closing &lt;/body&gt; tag on every page.</p>
              </div>

              <div className="divider" style={{ margin: "18px 0" }} />

              <form action={updateOrgSettings}>
                <input type="hidden" name="org_id" defaultValue={org.id} />
                <input type="hidden" name="form_section" value="widget" />
                <div className="row gap-12">
                  <div className="field" style={{ flex: 1 }}>
                    <div className="label">Assistant name</div>
                    <input
                      className="input focus-ring"
                      name="widget_agent_name"
                      defaultValue={org.widget_agent_name ?? ""}
                      placeholder="Velo Assistant"
                    />
                  </div>
                  <div className="field" style={{ flex: 1 }}>
                    <div className="label">Avatar URL</div>
                    <input
                      className="input focus-ring"
                      name="widget_avatar_url"
                      defaultValue={org.widget_avatar_url ?? ""}
                      placeholder="https://…/avatar.png"
                    />
                  </div>
                </div>
                <div className="field">
                  <div className="label">Greeting message</div>
                  <textarea
                    className="textarea focus-ring"
                    name="widget_greeting"
                    rows={2}
                    defaultValue={org.widget_greeting ?? ""}
                    placeholder="Hi! 👋 Looking for a home? Ask me anything or book a tour."
                  />
                  <p className="hint">First message visitors see when they open the chat.</p>
                </div>
                <div style={{ marginTop: 6 }}>
                  <button className="btn btn-accent focus-ring" type="submit">
                    Save widget
                  </button>
                </div>
              </form>
            </Card>
          )}

          {/* ---- CONNECTIONS ---- */}
          {tab === "connections" && (
            <Card className="card-pad fade-up">
              <SectionHead icon={<Plug size={15} />} title="Connections" accent />
              <p className="text-muted" style={{ fontSize: 12.5, margin: "0 0 14px" }}>
                Your public endpoints (base: {base}). Used by ElevenLabs + Typeform.
              </p>

              <div className="stack" style={{ gap: 12 }}>
                {connections.map((c) => (
                  <div key={c.label}>
                    <div className="label" style={{ marginBottom: 3 }}>
                      {c.label}
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, wordBreak: "break-all", color: "var(--muted)" }}>
                      {c.url}
                    </div>
                  </div>
                ))}
              </div>

              <div className="divider" style={{ margin: "18px 0" }} />

              {/* Agent + IDs as proof-of-setup */}
              <form action={provisionVoiceAgent}>
                {!agentConnected ? (
                  <>
                    <button type="submit" className="btn btn-accent focus-ring">
                      <Phone size={15} /> Set up voice agent
                    </button>
                    <p className="hint" style={{ marginTop: 8 }}>
                      Creates your ElevenLabs agent with the chosen voice + booking, and imports your number. Save the
                      voice first.
                    </p>
                  </>
                ) : (
                  <>
                    <button type="submit" className="btn btn-ghost btn-sm focus-ring">
                      Re-create agent
                    </button>
                    <p className="hint" style={{ marginTop: 6 }}>
                      Rebuilds the agent if you changed the voice or deployed to a new URL.
                    </p>
                  </>
                )}
              </form>

              <details style={{ marginTop: 14 }}>
                <summary
                  style={{
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: 600,
                    color: "var(--muted)",
                    listStyle: "none",
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <ChevronDown size={14} /> ElevenLabs IDs (proof of setup)
                </summary>
                <div className="stack" style={{ gap: 8, marginTop: 12 }}>
                  <div>
                    <div className="label" style={{ marginBottom: 3 }}>
                      Agent ID
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, wordBreak: "break-all", color: "var(--muted)" }}>
                      {org.default_agent_id || "— not set —"}
                    </div>
                  </div>
                  <div>
                    <div className="label" style={{ marginBottom: 3 }}>
                      Phone Number ID
                    </div>
                    <div className="mono" style={{ fontSize: 11.5, wordBreak: "break-all", color: "var(--muted)" }}>
                      {org.elevenlabs_phone_number_id || "— not set —"}
                    </div>
                  </div>
                  <p className="hint">Slug: {org.slug}</p>
                </div>
              </details>
            </Card>
          )}
        </div>

        {/* ---------- RIGHT: setup checklist ---------- */}
        <div className="stack">
          <Card className="card-pad">
            <div className="row-between" style={{ marginBottom: 10 }}>
              <div className="section-title">Setup checklist</div>
              <span className="cell-sub mono">
                {doneCount}/{checklist.length}
              </span>
            </div>
            <div className="stack" style={{ gap: 0 }}>
              {checklist.map((item, i) => (
                <div
                  key={item.label}
                  className="row-between"
                  style={{
                    padding: "10px 0",
                    borderBottom: i < checklist.length - 1 ? "1px solid var(--border)" : "none",
                  }}
                >
                  <span className="row gap-8" style={{ alignItems: "center" }}>
                    {item.ok ? (
                      <CheckCircle2 size={16} style={{ color: "var(--accent)", flexShrink: 0 }} />
                    ) : (
                      <Circle size={16} style={{ color: "var(--faint)", flexShrink: 0 }} />
                    )}
                    <span style={{ fontSize: 13, fontWeight: 550, color: item.ok ? "var(--text)" : "var(--muted)" }}>
                      {item.label}
                    </span>
                  </span>
                  {!item.ok && item.cta && (
                    <button
                      type="button"
                      className="link"
                      style={{ background: "none", border: "none", padding: 0, fontSize: 12.5 }}
                      onClick={() => setTab(item.cta!.tab)}
                    >
                      {item.cta.label}
                    </button>
                  )}
                </div>
              ))}
            </div>
            {doneCount === checklist.length && (
              <div
                className="row gap-8"
                style={{
                  marginTop: 12,
                  padding: "9px 11px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--positive-soft)",
                  color: "var(--positive)",
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                <CheckCircle2 size={14} /> Fully set up — you&apos;re calling live.
              </div>
            )}
          </Card>

          <Card className="card-pad">
            <div className="section-title" style={{ marginBottom: 8 }}>
              At a glance
            </div>
            <Glance label="Voice" value={selectedVoiceName} />
            <Glance label="Calendar" value={selectedEventTitle ?? (calConnected ? "Connected" : "Not set")} />
            <Glance label="Agent" value={agentConnected ? "Connected" : "Not set up"} />
            <Glance label="Mode" value={testMode ? "Test mode" : "Live calls"} last />
          </Card>
        </div>
      </div>
    </div>
  );
}

function SectionHead({
  icon,
  title,
  accent = false,
  inline = false,
}: {
  icon: ReactNode;
  title: string;
  accent?: boolean;
  inline?: boolean;
}) {
  return (
    <div className="row gap-8" style={{ marginBottom: inline ? 0 : 12 }}>
      <span className={`stat-ico${accent ? " accent" : ""}`}>{icon}</span>
      <span className="section-title">{title}</span>
    </div>
  );
}

function ChannelStatusRow({
  label,
  desc,
  on,
  last = false,
}: {
  label: string;
  desc: string;
  on: boolean;
  last?: boolean;
}) {
  return (
    <div
      className="row-between"
      style={{ padding: "12px 13px", borderBottom: last ? "none" : "1px solid var(--border)", alignItems: "flex-start" }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 600 }}>{label}</div>
        <div className="text-muted" style={{ fontSize: 12, marginTop: 2 }}>
          {desc}
        </div>
      </div>
      <span className={`pill pill-${on ? "pos" : "muted"}`} style={{ flexShrink: 0, marginLeft: 10 }}>
        {on ? "On" : "Off"}
      </span>
    </div>
  );
}

function Glance({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <div
      className="row-between"
      style={{ padding: "9px 0", borderBottom: last ? "none" : "1px solid var(--border)" }}
    >
      <span className="cell-sub">{label}</span>
      <span style={{ fontSize: 13, fontWeight: 550, textAlign: "right" }}>{value}</span>
    </div>
  );
}
