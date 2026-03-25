"use client";

import { useState } from "react";
import { CheckCircle2, Lock, Phone } from "lucide-react";
import { LoadingButton } from "@/components/ui/feedback";

interface PublicLeadFormProps {
  slug: string;
  businessName: string;
}

type Status = "idle" | "loading" | "ok" | "error";

/** Light-touch US-style phone formatting; never blocks other formats. */
function formatPhone(raw: string): string {
  const hasPlus = raw.trim().startsWith("+");
  const digits = raw.replace(/\D/g, "");
  if (hasPlus || digits.length > 10) return raw; // leave international / already-typed numbers alone
  const d = digits.slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

const TOUCH = { minHeight: 44 } as const;

export default function PublicLeadForm({ slug, businessName }: PublicLeadFormProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [service, setService] = useState("");
  const [issue, setIssue] = useState("");
  const [location, setLocation] = useState("");
  const [urgency, setUrgency] = useState("As soon as possible");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [errorMsg, setErrorMsg] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("loading");
    setErrorMsg("");
    try {
      const res = await fetch("/api/public/lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, name, phone, email, service, issue, location, urgency, consent }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setStatus("ok");
      } else {
        setStatus("error");
        setErrorMsg(json.error || "Something went wrong");
      }
    } catch {
      setStatus("error");
      setErrorMsg("Something went wrong");
    }
  }

  if (status === "ok") {
    const firstName = name.trim().split(/\s+/)[0] || "there";
    return (
      <div
        className="fade-up"
        style={{
          textAlign: "center",
          padding: "26px 18px",
          borderRadius: "var(--radius)",
          background: "var(--positive-soft)",
        }}
      >
        <span
          style={{
            display: "grid",
            placeItems: "center",
            width: 56,
            height: 56,
            margin: "0 auto 14px",
            borderRadius: "50%",
            background: "var(--positive)",
            color: "#fff",
            animation: "fadeUp var(--duration-base) var(--ease) both",
          }}
        >
          <CheckCircle2 size={28} />
        </span>
        <h2 style={{ fontSize: 18, fontWeight: 680, letterSpacing: "-0.01em", margin: 0, color: "var(--positive)" }}>
          Thanks, {firstName}!
        </h2>
        <p style={{ fontSize: 14, color: "var(--text)", margin: "8px 0 0", lineHeight: 1.5 }}>
          {businessName} will call you within <strong>2 minutes</strong> to help and get you scheduled.
        </p>
        <p className="row gap-8" style={{ justifyContent: "center", fontSize: 12.5, color: "var(--muted)", marginTop: 14 }}>
          <Phone size={13} /> Keep your phone nearby — we&apos;re reaching out now.
        </p>
      </div>
    );
  }

  const loading = status === "loading";

  return (
    <form className="stack gap-12" onSubmit={handleSubmit}>
      <div className="field">
        <label className="label req" htmlFor="name" style={{ fontSize: 13 }}>
          Full name
        </label>
        <input
          id="name"
          className="input focus-ring"
          type="text"
          autoComplete="name"
          required
          style={TOUCH}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>

      <div className="field">
        <label className="label req" htmlFor="phone" style={{ fontSize: 13 }}>
          Phone number
        </label>
        <input
          id="phone"
          className="input focus-ring"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          placeholder="(555) 123-4567"
          style={TOUCH}
          value={phone}
          onChange={(e) => setPhone(formatPhone(e.target.value))}
        />
        <span className="hint">This is the number we&apos;ll call you back on.</span>
      </div>

      <div className="field">
        <label className="label req" htmlFor="email" style={{ fontSize: 13 }}>
          Email
        </label>
        <input
          id="email"
          className="input focus-ring"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          style={TOUCH}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div className="field">
        <label className="label req" htmlFor="service" style={{ fontSize: 13 }}>
          What do you need help with?
        </label>
        <input
          id="service"
          className="input focus-ring"
          type="text"
          required
          style={TOUCH}
          value={service}
          onChange={(e) => setService(e.target.value)}
        />
      </div>

      <div className="field">
        <label className="label" htmlFor="issue" style={{ fontSize: 13 }}>
          Describe your issue
        </label>
        <textarea
          id="issue"
          className="textarea focus-ring"
          rows={3}
          value={issue}
          onChange={(e) => setIssue(e.target.value)}
        />
      </div>

      <div className="field">
        <label className="label" htmlFor="location" style={{ fontSize: 13 }}>
          Location / address
        </label>
        <input
          id="location"
          className="input focus-ring"
          type="text"
          autoComplete="street-address"
          style={TOUCH}
          value={location}
          onChange={(e) => setLocation(e.target.value)}
        />
      </div>

      <div className="field">
        <label className="label" htmlFor="urgency" style={{ fontSize: 13 }}>
          How soon?
        </label>
        <select
          id="urgency"
          className="select focus-ring"
          style={TOUCH}
          value={urgency}
          onChange={(e) => setUrgency(e.target.value)}
        >
          <option value="As soon as possible">As soon as possible</option>
          <option value="This week">This week</option>
          <option value="This month">This month</option>
          <option value="Just researching">Just researching</option>
        </select>
      </div>

      <div className="checkrow">
        <input
          id="consent"
          type="checkbox"
          required
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          style={{ width: 18, height: 18 }}
        />
        <label htmlFor="consent">
          {`I agree that ${businessName} may call and text me about my request, including with an automated assistant. Consent isn’t a condition of purchase.`}
        </label>
      </div>

      {status === "error" && <div className="form-error">{errorMsg}</div>}

      <LoadingButton
        type="submit"
        variant="accent"
        loading={loading}
        className="btn-block focus-ring"
        style={{ minHeight: 48, fontSize: 14 }}
      >
        {loading ? "Submitting…" : "Request a callback"}
      </LoadingButton>

      <p
        className="row gap-8"
        style={{ justifyContent: "center", fontSize: 11.5, color: "var(--faint)", marginTop: 2 }}
      >
        <Lock size={12} /> Secure &amp; private · Powered by Velo
      </p>
    </form>
  );
}
