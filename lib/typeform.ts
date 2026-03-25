import type { RawLeadInput } from "./leads";

/** Parse a Typeform `form_response` webhook payload into a RawLeadInput. */

interface TFField {
  id?: string;
  ref?: string;
  title?: string;
  type?: string;
}
interface TFAnswer {
  field?: { id?: string; ref?: string; type?: string };
  type?: string;
  [k: string]: unknown;
}

const FIELD_MAP: Record<string, { refs: string[]; keywords: string[] }> = {
  name: { refs: ["full_name", "name"], keywords: ["name"] },
  phone: { refs: ["phone", "phone_number"], keywords: ["phone", "mobile", "cell", "number"] },
  email: { refs: ["email"], keywords: ["email", "e-mail"] },
  service: { refs: ["service", "service_needed"], keywords: ["service", "business", "type", "need"] },
  issue: { refs: ["issue", "describe_issue", "details"], keywords: ["issue", "describe", "problem", "detail", "help"] },
  location: { refs: ["location", "property_location", "address"], keywords: ["location", "address", "property", "city", "zip"] },
  urgency: { refs: ["urgency", "how_soon"], keywords: ["urgency", "urgent", "soon", "timeline", "when"] },
  consent: { refs: ["consent", "call_consent"], keywords: ["consent", "agree", "permission"] },
};

function extractAnswerValue(a: TFAnswer): unknown {
  switch (a.type) {
    case "text":
    case "long_text":
      return a.text;
    case "email":
      return a.email;
    case "phone_number":
      return a.phone_number;
    case "number":
      return a.number;
    case "boolean":
      return a.boolean;
    case "choice":
      return (a.choice as { label?: string; other?: string })?.label ?? (a.choice as { other?: string })?.other;
    case "choices":
      return ((a.choices as { labels?: string[] })?.labels || []).join(", ");
    default:
      return a.text ?? a.email ?? a.phone_number ?? a.number;
  }
}

export interface ParsedTypeform {
  ok: boolean;
  reason?: string;
  lead?: RawLeadInput;
  meta?: { formId?: string; formTitle?: string; token?: string; submittedAt?: string; hidden: Record<string, unknown> };
}

export function parseTypeformPayload(body: { form_response?: Record<string, unknown> }): ParsedTypeform {
  const fr = body?.form_response as
    | {
        form_id?: string;
        token?: string;
        submitted_at?: string;
        definition?: { title?: string; fields?: TFField[] };
        answers?: TFAnswer[];
        hidden?: Record<string, unknown>;
      }
    | undefined;
  if (!fr) return { ok: false, reason: "not_a_form_response" };

  const fieldsById: Record<string, TFField> = {};
  for (const f of fr.definition?.fields || []) if (f.id) fieldsById[f.id] = f;

  const annotated = (fr.answers || []).map((a) => {
    const def = (a.field?.id && fieldsById[a.field.id]) || ({} as TFField);
    return { ref: a.field?.ref || def.ref || "", title: def.title || "", type: a.type, value: extractAnswerValue(a) };
  });

  const titleMatches = (title: string, kws: string[]) => {
    const t = String(title || "").toLowerCase();
    return kws.some((k) => t.includes(k));
  };

  const pick = (canonical: keyof typeof FIELD_MAP) => {
    const { refs, keywords } = FIELD_MAP[canonical];
    let hit = annotated.find((a) => refs.includes(a.ref));
    if (hit) return hit.value;
    hit = annotated.find((a) => titleMatches(a.title, keywords));
    return hit?.value;
  };

  const phoneByType = annotated.find((a) => a.type === "phone_number")?.value;
  const emailByType = annotated.find((a) => a.type === "email")?.value;
  const s = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());

  const lead: RawLeadInput = {
    name: s(pick("name")),
    phone: s(pick("phone") ?? phoneByType),
    email: s(pick("email") ?? emailByType),
    service: s(pick("service")),
    issue: s(pick("issue")),
    location: s(pick("location")),
    urgency: s(pick("urgency")),
    consent: pick("consent") as boolean | string | null,
    verticalHint: s((fr.hidden as Record<string, unknown>)?.vertical),
  };

  return {
    ok: true,
    lead,
    meta: { formId: fr.form_id, formTitle: fr.definition?.title, token: fr.token, submittedAt: fr.submitted_at, hidden: fr.hidden || {} },
  };
}
