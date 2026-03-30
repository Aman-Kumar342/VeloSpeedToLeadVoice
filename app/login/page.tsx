"use client";

// Email verification requires Supabase Auth → "Confirm email" = ON.
// This UI handles both cases gracefully: when confirmation is ON, sign-up
// returns no session and we show a "Verify your email" card; when it's OFF,
// sign-up returns a session immediately and we route straight into the app.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Zap, Eye, EyeOff, MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { LoadingButton } from "@/components/ui/feedback";

type Mode = "signin" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentVerification, setSentVerification] = useState(false);
  const [magicSent, setMagicSent] = useState(false);

  const redirectTo =
    typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : undefined;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMagicSent(false);

    if (mode === "signup" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    const supabase = createClient();

    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectTo },
        });
        if (error) {
          setError(error.message);
          return;
        }
        if (data.session) {
          router.push("/");
          router.refresh();
        } else {
          setSentVerification(true);
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          if (/confirm|verified/i.test(error.message)) {
            setSentVerification(true);
          } else {
            setError(error.message);
          }
          return;
        }
        router.push("/");
        router.refresh();
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setError(null);
    setLoading(true);
    const supabase = createClient();
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email,
        options: { emailRedirectTo: redirectTo },
      });
      if (error) setError(error.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleMagicLink() {
    setError(null);
    setMagicSent(false);

    if (!email) {
      setError("Enter your email first.");
      return;
    }

    setLoading(true);
    const supabase = createClient();
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: redirectTo },
      });
      if (error) {
        setError(error.message);
        return;
      }
      setMagicSent(true);
    } finally {
      setLoading(false);
    }
  }

  function flipMode() {
    setMode((m) => (m === "signin" ? "signup" : "signin"));
    setError(null);
    setMagicSent(false);
  }

  // Email-verification confirmation state (sign-up with "Confirm email" ON,
  // or a sign-in attempt against an unconfirmed account).
  if (sentVerification) {
    return (
      <div className="centered">
        <div className="card card-pad auth-card fade-up">
          <div className="brand">
            <span className="brand-mark">
              <Zap size={16} />
            </span>
            <span className="brand-name">Velo</span>
          </div>

          <div className="stack gap-12" style={{ alignItems: "center", textAlign: "center", marginTop: 8 }}>
            <span
              className="brand-mark"
              style={{ width: 40, height: 40, borderRadius: 12 }}
              aria-hidden
            >
              <MailCheck size={18} />
            </span>
            <h2 style={{ fontSize: 18, fontWeight: 680, letterSpacing: "-0.01em", margin: 0 }}>
              Verify your email
            </h2>
            <p className="text-muted" style={{ margin: 0 }}>
              We sent a confirmation link to <strong>{email}</strong>. Click it to finish creating
              your account.
            </p>
          </div>

          {error && (
            <div className="form-error" style={{ marginTop: 16 }}>
              {error}
            </div>
          )}

          <LoadingButton
            type="button"
            variant="ghost"
            loading={loading}
            className="btn-block focus-ring"
            style={{ marginTop: 16 }}
            onClick={handleResend}
          >
            {loading ? "Please wait…" : "Resend email"}
          </LoadingButton>

          <button
            type="button"
            className="link btn-block focus-ring"
            style={{ marginTop: 14, background: "none", border: "none" }}
            onClick={() => {
              setSentVerification(false);
              setError(null);
            }}
          >
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="centered">
      <div className="card card-pad auth-card fade-up">
        <div className="brand">
          <span className="brand-mark">
            <Zap size={16} />
          </span>
          <span className="brand-name">Velo</span>
        </div>

        <p className="text-muted" style={{ textAlign: "center", marginTop: 2 }}>
          {mode === "signin"
            ? "Sign in to your workspace."
            : "Create your account to get started."}
        </p>

        <form onSubmit={handleSubmit} className="stack gap-12" style={{ marginTop: 20 }}>
          <div className="field">
            <label className="label req" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              className="input focus-ring"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
            />
          </div>

          <div className="field">
            <label className="label req" htmlFor="password">
              Password
            </label>
            <div className="row" style={{ position: "relative" }}>
              <input
                id="password"
                className="input focus-ring"
                type={showPassword ? "text" : "password"}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{ paddingRight: 40 }}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm focus-ring"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((s) => !s)}
                style={{
                  position: "absolute",
                  right: 4,
                  top: "50%",
                  transform: "translateY(-50%)",
                  border: "none",
                  background: "none",
                  padding: 6,
                }}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
            {mode === "signup" && <span className="hint">At least 8 characters</span>}
          </div>

          {error && <div className="form-error">{error}</div>}
          {magicSent && <div className="form-ok">Check your email for a sign-in link.</div>}

          <LoadingButton type="submit" variant="accent" loading={loading} className="btn-block focus-ring">
            {loading ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
          </LoadingButton>
        </form>

        <LoadingButton
          type="button"
          variant="ghost"
          loading={false}
          disabled={loading}
          className="btn-block focus-ring"
          style={{ marginTop: 10 }}
          onClick={handleMagicLink}
        >
          Email me a sign-in link
        </LoadingButton>

        <p className="text-muted" style={{ textAlign: "center", marginTop: 16, fontSize: 13 }}>
          {mode === "signin" ? "Don't have an account? " : "Already have an account? "}
          <button
            type="button"
            className="link focus-ring"
            style={{ background: "none", border: "none", padding: 0 }}
            onClick={flipMode}
          >
            {mode === "signin" ? "Sign up" : "Sign in"}
          </button>
        </p>
      </div>
    </div>
  );
}
