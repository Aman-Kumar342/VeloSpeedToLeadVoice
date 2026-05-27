import type { RawLeadInput } from "./leads";

/** Minimal RFC-4180-ish CSV parser (handles quotes, commas, CRLF, quoted newlines). */
export function parseCsv(input: string): { headers: string[]; rows: Record<string, string>[] } {
  const text = String(input || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!text) return { headers: [], rows: [] };

  const records: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); records.push(row); row = []; field = ""; }
    else field += c;
  }
  row.push(field);
  records.push(row);

  const headers = (records.shift() || []).map((h) => h.trim());
  const rows = records
    .filter((r) => r.some((c) => c.trim() !== ""))
    .map((r) => {
      const o: Record<string, string> = {};
      headers.forEach((h, idx) => { o[h] = (r[idx] ?? "").trim(); });
      return o;
    });
  return { headers, rows };
}

/** Map a CSV row (any sensible headers) to a lead input by fuzzy header matching. */
export function rowToLead(row: Record<string, string>): RawLeadInput {
  const find = (keys: string[]): string => {
    for (const [k, v] of Object.entries(row)) {
      const lk = k.toLowerCase();
      if (keys.some((x) => lk.includes(x))) return v;
    }
    return "";
  };
  return {
    name: find(["name", "contact", "full"]),
    phone: find(["phone", "mobile", "cell", "number", "tel", "whatsapp"]),
    email: find(["email", "e-mail"]),
    service: find(["service", "interest", "type", "product"]),
    issue: find(["issue", "note", "description", "detail", "message", "problem", "comment"]),
    location: find(["location", "address", "city", "area", "zip", "state", "pincode"]),
    urgency: find(["urgency", "timeline", "when", "priority"]),
    consent: find(["consent", "opt-in", "optin"]) || undefined,
  };
}

export function csvToLeads(text: string): { leads: RawLeadInput[]; headers: string[]; rowCount: number } {
  const { headers, rows } = parseCsv(text);
  return { headers, rowCount: rows.length, leads: rows.map(rowToLead) };
}
