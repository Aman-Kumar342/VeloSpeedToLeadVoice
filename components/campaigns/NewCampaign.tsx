"use client";

import { useRef, useState, type DragEvent, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { csvToLeads } from "@/lib/csv";
import type { RawLeadInput } from "@/lib/leads";
import { Card, CardHead } from "@/components/ui/primitives";

interface ImportResult {
  campaignId: string;
  inserted: number;
  invalid: number;
}

export function NewCampaign({
  verticals,
  defaultVertical,
}: {
  verticals: { key: string; displayName: string }[];
  defaultVertical: string;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState("");
  const [vertical, setVertical] = useState(defaultVertical);
  const [csv, setCsv] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [preview, setPreview] = useState<{ leads: RawLeadInput[]; headers: string[]; rowCount: number } | null>(null);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function ingest(text: string) {
    setCsv(text);
    setError(null);
    setResult(null);
    const trimmed = text.trim();
    if (!trimmed) {
      setPreview(null);
      return;
    }
    try {
      setPreview(csvToLeads(text));
    } catch {
      setPreview(null);
      setError("Could not parse that CSV.");
    }
  }

  function readFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => ingest(String(reader.result || ""));
    reader.readAsText(file);
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readFile(file);
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) readFile(file);
  }

  async function submit() {
    if (loading) return;
    if (!csv.trim()) {
      setError("Add some leads first — drop a CSV or paste one.");
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, vertical, csv }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<ImportResult> & { error?: string };
      if (!res.ok || data.error || !data.campaignId) {
        setError(data.error || "Import failed. Please try again.");
      } else {
        setResult({ campaignId: data.campaignId, inserted: data.inserted ?? 0, invalid: data.invalid ?? 0 });
        router.refresh();
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const previewLeads = preview ? preview.leads.slice(0, 5) : [];

  return (
    <Card>
      <CardHead title="Import leads" sub="Name the campaign, pick a vertical, then add your list." />
      <div className="card-body stack gap-12">
        <div className="grid grid-2">
          <div className="field">
            <label className="label">Campaign name</label>
            <input
              className="input"
              placeholder="March homeowner list"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="label">Vertical</label>
            <select className="select" value={vertical} onChange={(e) => setVertical(e.target.value)}>
              {verticals.map((v) => (
                <option key={v.key} value={v.key}>
                  {v.displayName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <div className="row-between">
            <label className="label">Leads CSV</label>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowPaste((s) => !s)}
            >
              {showPaste ? "Use file upload" : "or paste CSV"}
            </button>
          </div>

          {showPaste ? (
            <textarea
              className="textarea"
              rows={6}
              placeholder="name,phone,email&#10;Jane Doe,+1 555 123 4567,jane@example.com"
              value={csv}
              onChange={(e) => ingest(e.target.value)}
            />
          ) : (
            <>
              <div
                className={`dropzone${dragging ? " drag" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => fileRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") fileRef.current?.click();
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                <Upload size={26} />
                <div className="fw-600">Drop a CSV here or click to choose</div>
                <div className="fs-12 text-faint">Headers like name, phone, email are matched automatically.</div>
              </div>
              <input ref={fileRef} type="file" accept=".csv" hidden onChange={onPick} />
            </>
          )}
        </div>

        {preview && (
          <div className="stack gap-8">
            <div className="fs-13 fw-600">{preview.rowCount} leads detected</div>
            {preview.headers.length > 0 && (
              <div className="row gap-8" style={{ flexWrap: "wrap" }}>
                {preview.headers.map((h) => (
                  <span key={h} className="chip">
                    {h}
                  </span>
                ))}
              </div>
            )}
            {previewLeads.length > 0 && (
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Phone</th>
                      <th>Email</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewLeads.map((l, i) => (
                      <tr key={i}>
                        <td className="cell-strong">{l.name || "—"}</td>
                        <td className="cell-sub">{l.phone || "—"}</td>
                        <td className="cell-sub">{l.email || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {preview.rowCount > previewLeads.length && (
              <div className="fs-12 text-faint">Showing first {previewLeads.length} of {preview.rowCount}.</div>
            )}
          </div>
        )}

        {error && <div className="form-error">{error}</div>}

        {result ? (
          <div className="stack gap-8">
            <div className="form-ok">
              Imported {result.inserted} leads ({result.invalid} had invalid phones).
            </div>
            <div>
              <Link href={`/campaigns/${result.campaignId}`} className="btn btn-accent">
                Open campaign →
              </Link>
            </div>
          </div>
        ) : (
          <div>
            <button className="btn btn-accent" onClick={submit} disabled={loading}>
              {loading ? (
                <>
                  <span className="spinner on-accent" />
                  Importing…
                </>
              ) : (
                "Create & import"
              )}
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}
