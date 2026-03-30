"use client";

import { useRef, useState } from "react";
import {
  Zap,
  Building2,
  Mic,
  CheckCircle2,
  Check,
  Play,
  Pause,
  CalendarCheck,
  Phone,
} from "lucide-react";
import { createOrg } from "@/app/actions";
import { LoadingButton } from "@/components/ui/feedback";

const INDUSTRIES = [
  { key: "roofing", label: "Roofing / Home exterior" },
  { key: "hvac", label: "HVAC / Plumbing" },
  { key: "realestate", label: "Real estate" },
  { key: "dental", label: "Dental / Medical" },
  { key: "legal", label: "Legal services" },
  { key: "general", label: "Other / General" },
];

/** Natural US voices — same ids the agent uses; previews via ElevenLabs CDN. */
const VOICES = [
  { id: "cjVigY5qzO86Huf0OWal", name: "Eric", desc: "Smooth, trustworthy", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/cjVigY5qzO86Huf0OWal/d098fda0-6456-4030-b3d8-63aa048c9070.mp3" },
  { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica", desc: "Warm, bright", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/cgSgspJ2msm6clMCkdW9/56a97bf8-b69b-448f-846c-c3a11683d45a.mp3" },
  { id: "iP95p4xoKVk53GoZ742B", name: "Chris", desc: "Down-to-earth", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/iP95p4xoKVk53GoZ742B/3f4bde72-cc48-40dd-829f-57fbf906f4d7.mp3" },
  { id: "bIHbv24MWmeRgasZH58o", name: "Will", desc: "Relaxed", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/bIHbv24MWmeRgasZH58o/8caf8f3d-ad29-4980-af41-53f20c72d7a4.mp3" },
];

const STEPS = ["Business", "Voice", "Verify"] as const;

export default function OnboardingPage() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState(INDUSTRIES[0].key);
  const [voiceId, setVoiceId] = useState(VOICES[0].id);
  const [submitting, setSubmitting] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  function playSample(v: (typeof VOICES)[number]) {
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

  function next() {
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }
  function back() {
    setStep((s) => Math.max(s - 1, 0));
  }

  function finish() {
    if (audioRef.current) audioRef.current.pause();
    setSubmitting(true);
    formRef.current?.requestSubmit();
  }

  const selectedVoice = VOICES.find((v) => v.id === voiceId) ?? VOICES[0];
  const selectedIndustry = INDUSTRIES.find((i) => i.key === industry) ?? INDUSTRIES[0];
  const canContinue = step !== 0 || name.trim().length > 0;

  return (
    <div className="centered">
      <div className="card card-pad auth-card fade-up" style={{ maxWidth: 440 }}>
        <div className="brand">
          <span className="brand-mark">
            <Zap size={16} />
          </span>
          <span className="brand-name">Velo</span>
        </div>

        {/* Stepper */}
        <div className="row gap-8" style={{ justifyContent: "center", margin: "16px 0 6px" }}>
          {STEPS.map((label, i) => (
            <div key={label} className="row gap-8" style={{ alignItems: "center" }}>
              <span
                aria-current={i === step ? "step" : undefined}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  fontSize: 12,
                  fontWeight: 700,
                  flexShrink: 0,
                  background: i < step ? "var(--accent)" : i === step ? "var(--accent-soft)" : "var(--surface-3)",
                  color: i < step ? "#fff" : i === step ? "var(--accent-strong)" : "var(--faint)",
                  border: i === step ? "1px solid var(--accent-line)" : "1px solid transparent",
                  transition: "all var(--duration-base) var(--ease)",
                }}
              >
                {i < step ? <Check size={13} /> : i + 1}
              </span>
              {i < STEPS.length - 1 && (
                <span
                  style={{
                    width: 26,
                    height: 2,
                    borderRadius: 2,
                    background: i < step ? "var(--accent)" : "var(--border)",
                    transition: "background var(--duration-base) var(--ease)",
                  }}
                />
              )}
            </div>
          ))}
        </div>
        <p className="eyebrow" style={{ textAlign: "center", marginTop: 4 }}>
          Step {step + 1} of {STEPS.length} — {STEPS[step]}
        </p>

        {/* Hidden form — actually submits to createOrg on finish */}
        <form ref={formRef} action={createOrg} style={{ display: "contents" }}>
          <input type="hidden" name="name" value={name} />
          <input type="hidden" name="default_vertical" value={industry} />
          <input type="hidden" name="elevenlabs_voice_id" value={voiceId} />

          {/* ---------- STEP 1 — Business ---------- */}
          {step === 0 && (
            <div className="fade-up" style={{ marginTop: 14 }}>
              <div className="row gap-8" style={{ marginBottom: 8 }}>
                <span className="stat-ico accent">
                  <Building2 size={15} />
                </span>
                <h2 style={{ fontSize: 17, fontWeight: 680, letterSpacing: "-0.01em", margin: 0 }}>
                  Create your business
                </h2>
              </div>
              <p className="text-muted" style={{ fontSize: 13, marginBottom: 14 }}>
                This is where your leads, calls and settings will live.
              </p>

              <div className="field">
                <label className="label req" htmlFor="biz-name">
                  Business name
                </label>
                <input
                  id="biz-name"
                  className="input focus-ring"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && canContinue) {
                      e.preventDefault();
                      next();
                    }
                  }}
                  autoFocus
                  placeholder="e.g. Apex Roofing"
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="biz-industry">
                  Industry
                </label>
                <select
                  id="biz-industry"
                  className="select focus-ring"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                >
                  {INDUSTRIES.map((i) => (
                    <option key={i.key} value={i.key}>
                      {i.label}
                    </option>
                  ))}
                </select>
                <span className="hint">Tunes how the agent talks and what it qualifies for.</span>
              </div>
            </div>
          )}

          {/* ---------- STEP 2 — Voice ---------- */}
          {step === 1 && (
            <div className="fade-up" style={{ marginTop: 14 }}>
              <div className="row gap-8" style={{ marginBottom: 8 }}>
                <span className="stat-ico accent">
                  <Mic size={15} />
                </span>
                <h2 style={{ fontSize: 17, fontWeight: 680, letterSpacing: "-0.01em", margin: 0 }}>
                  Choose a voice
                </h2>
              </div>
              <p className="text-muted" style={{ fontSize: 13, marginBottom: 14 }}>
                This is how {name.trim() || "your business"} sounds on calls. Tap to preview.
              </p>

              <div className="stack" style={{ gap: 8 }}>
                {VOICES.map((v) => {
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
                        padding: "11px 13px",
                        borderRadius: "var(--radius-sm)",
                        border: `1px solid ${active ? "var(--accent-line)" : "var(--border)"}`,
                        background: active ? "var(--accent-soft)" : "var(--surface)",
                        cursor: "pointer",
                        transition: "border-color 0.15s, background 0.15s",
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
                          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--accent)" }} />
                        )}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>{v.name}</div>
                        <div className="text-muted" style={{ fontSize: 12 }}>
                          {v.desc}
                        </div>
                      </div>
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
                    </div>
                  );
                })}
              </div>
              <p className="hint" style={{ marginTop: 10 }}>
                You can change the voice anytime in Settings.
              </p>
            </div>
          )}

          {/* ---------- STEP 3 — Verify ---------- */}
          {step === 2 && (
            <div className="fade-up" style={{ marginTop: 14 }}>
              <div className="row gap-8" style={{ marginBottom: 8 }}>
                <span className="stat-ico accent">
                  <CheckCircle2 size={15} />
                </span>
                <h2 style={{ fontSize: 17, fontWeight: 680, letterSpacing: "-0.01em", margin: 0 }}>
                  You&apos;re ready to go
                </h2>
              </div>
              <p className="text-muted" style={{ fontSize: 13, marginBottom: 14 }}>
                We&apos;ll finish setting up {name.trim() || "your business"} and take you to your dashboard.
              </p>

              <div
                className="stack"
                style={{
                  gap: 0,
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm)",
                  overflow: "hidden",
                }}
              >
                <ChecklistRow done label="Business created" value={name.trim() || selectedIndustry.label} />
                <ChecklistRow done label="Voice selected" value={`${selectedVoice.name} — ${selectedVoice.desc}`} />
                <ChecklistRow done label="AI agent + phone number" value="Pre-assigned, call-ready" />
                <ChecklistRow last label="Connect your calendar" value="Optional — add in Settings" />
              </div>

              <div
                className="row gap-8"
                style={{
                  marginTop: 14,
                  padding: "10px 12px",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--accent-soft)",
                  color: "var(--accent-strong)",
                  fontSize: 12.5,
                }}
              >
                <Phone size={14} style={{ flexShrink: 0 }} />
                <span>After this you can place a test call from Settings to hear it live.</span>
              </div>
            </div>
          )}

          {/* ---------- Nav buttons ---------- */}
          <div className="row gap-8" style={{ marginTop: 20, justifyContent: "space-between" }}>
            {step > 0 ? (
              <button type="button" className="btn btn-ghost focus-ring" onClick={back} disabled={submitting}>
                Back
              </button>
            ) : (
              <span />
            )}
            {step < STEPS.length - 1 ? (
              <button type="button" className="btn btn-accent focus-ring" onClick={next} disabled={!canContinue}>
                Continue
              </button>
            ) : (
              <LoadingButton
                type="button"
                variant="accent"
                loading={submitting}
                onClick={finish}
                className="focus-ring"
              >
                <CalendarCheck size={15} /> Finish setup
              </LoadingButton>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

function ChecklistRow({
  done = false,
  last = false,
  label,
  value,
}: {
  done?: boolean;
  last?: boolean;
  label: string;
  value: string;
}) {
  return (
    <div
      className="row-between"
      style={{ padding: "11px 13px", borderBottom: last ? "none" : "1px solid var(--border)" }}
    >
      <span className="row gap-8" style={{ alignItems: "center" }}>
        {done ? (
          <CheckCircle2 size={16} style={{ color: "var(--accent)", flexShrink: 0 }} />
        ) : (
          <span
            style={{
              width: 16,
              height: 16,
              borderRadius: "50%",
              border: "2px solid var(--border-strong)",
              flexShrink: 0,
            }}
          />
        )}
        <span style={{ fontSize: 13, fontWeight: 550, color: done ? "var(--text)" : "var(--muted)" }}>{label}</span>
      </span>
      <span className="cell-sub" style={{ textAlign: "right", fontSize: 12 }}>
        {value}
      </span>
    </div>
  );
}
