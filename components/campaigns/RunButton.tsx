"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PhoneCall } from "lucide-react";

interface RunResult {
  placed: number;
  skipped: number;
  total: number;
}

export function RunButton({ campaignId, pending }: { campaignId: string; pending: number }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    if (pending === 0 || loading) return;
    if (!window.confirm(`This will place real calls to ${pending} leads. Continue?`)) return;

    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/run`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as Partial<RunResult> & { error?: string };
      if (!res.ok || data.error) {
        setError(data.error || "Something went wrong.");
      } else {
        setResult({ placed: data.placed ?? 0, skipped: data.skipped ?? 0, total: data.total ?? 0 });
        router.refresh();
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="row gap-8">
      {result && (
        <span className="fs-13 text-muted">
          Placed {result.placed} of {result.total}.
        </span>
      )}
      {error && <span className="fs-13 form-error">{error}</span>}
      <button className="btn btn-accent" onClick={run} disabled={loading || pending === 0}>
        {loading ? (
          <>
            <span className="spinner on-accent" />
            Calling…
          </>
        ) : (
          <>
            <PhoneCall size={15} />
            Call {pending} leads
          </>
        )}
      </button>
    </div>
  );
}
