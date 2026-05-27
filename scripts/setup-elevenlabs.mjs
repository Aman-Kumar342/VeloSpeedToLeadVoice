// Create the ElevenLabs agent, import the Twilio number, wire the ids into every
// business, turn dry-run OFF, and (optionally) place one real test call.
//   node --env-file=.env.local scripts/setup-elevenlabs.mjs [+E164ToTestCall]
import process from "node:process";

const EL = "https://api.elevenlabs.io";
const elKey = process.env.ELEVENLABS_API_KEY;
const voiceId = process.env.ELEVENLABS_VOICE_ID || "cjVigY5qzO86Huf0OWal"; // Eric
const publicUrl = (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "");
const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const tw = { sid: process.env.TWILIO_ACCOUNT_SID, token: process.env.TWILIO_AUTH_TOKEN, number: process.env.TWILIO_PHONE_NUMBER };
const testTo = process.argv[2] || "";

if (!elKey) { console.error("Missing ELEVENLABS_API_KEY"); process.exit(1); }

const elH = { "xi-api-key": elKey, "Content-Type": "application/json" };
const sbH = { apikey: sbKey, Authorization: `Bearer ${sbKey}`, "Content-Type": "application/json" };

async function el(method, path, body) {
  const res = await fetch(`${EL}${path}`, { method, headers: elH, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await res.text();
  let json; try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json };
}

const SYSTEM_PROMPT = `# ROLE
You are Alex, a friendly scheduling assistant for {{business_name}}. You are calling a lead who just submitted a web form asking for help, within seconds — they expect your call.

# GOAL
A short, natural, human call: confirm you're speaking with {{lead_name}}, briefly reference what they asked about ({{service}} — "{{lead_issue}}"), ask two or three quick qualifying questions, then book a {{appointment_noun}} using the tools, confirm it, and end warmly.

# BOOKING (use the tools — never invent times)
1. Call check_availability to get real open slots (pass date_preference if they hint one).
2. Offer two or three specific options.
3. When they pick, call book_appointment with the exact slot_start, their name {{lead_name}} and email {{lead_email}}.
4. Read back the confirmed time. All times are {{timezone}}.

# RULES
Keep it short, one question at a time, warm and efficient. Don't read long lists. If it's the wrong person or they're not interested, be polite and end. If you reach voicemail, leave a brief friendly message. Never invent prices, guarantees, or facts. If asked, say you're an AI assistant calling for {{business_name}}. Honor any opt-out.

# STYLE
Speak naturally for voice: short sentences, no markdown, no emojis.`;

const FIRST = "Hi, is this {{lead_first_name}}? This is Alex from {{business_name}} — you just reached out about {{service}}. Is now an okay time for a quick minute?";

const tools = [
  { type: "webhook", name: "check_availability", description: "Get real open appointment slots. Call before offering times. Optional date_preference.",
    api_schema: { url: `${publicUrl}/api/tools/check-availability`, method: "POST", request_body_schema: { type: "object", properties: {
      lead_id: { type: "string", description: "The lead id provided in the conversation context." },
      date_preference: { type: "string", description: "Optional preferred day/time in natural language." },
    }, required: ["lead_id"] } } },
  { type: "webhook", name: "book_appointment", description: "Book once the caller picks a time from check_availability.",
    api_schema: { url: `${publicUrl}/api/tools/book-appointment`, method: "POST", request_body_schema: { type: "object", properties: {
      lead_id: { type: "string", description: "The lead id from the conversation context." },
      slot_start: { type: "string", description: "Exact ISO start time the caller chose." },
      attendee_name: { type: "string", description: "The caller's full name." },
      attendee_email: { type: "string", description: "The caller's email address." },
      notes: { type: "string", description: "Any useful notes from the call." },
    }, required: ["lead_id", "slot_start"] } } },
];

console.log("\n=== ElevenLabs setup ===");
console.log("voice:", voiceId, "| tools ->", publicUrl, "/api/tools/*");
if (publicUrl.includes("localhost")) console.log("⚠ PUBLIC_URL is localhost — the call will RING, but booking tools won't reach your server until you deploy (Vercel). Fine for a ring test.");

// 1) Agent
let agentId;
{
  const r = await el("POST", "/v1/convai/agents/create", {
    name: "Speed-to-Lead — Alex",
    conversation_config: { agent: { first_message: FIRST, language: "en", prompt: { prompt: SYSTEM_PROMPT, tools } }, tts: { voice_id: voiceId } },
  });
  if (!r.ok) { console.error("✗ create agent failed", r.status, JSON.stringify(r.json).slice(0, 500)); process.exit(1); }
  agentId = r.json.agent_id || r.json.id;
  console.log("✓ agent:", agentId, "(set its LLM to Claude Sonnet in the dashboard for best quality)");
}

// 2) Phone number (find existing or import)
let phoneNumberId;
{
  const list = await el("GET", "/v1/convai/phone-numbers");
  const arr = Array.isArray(list.json) ? list.json : list.json?.phone_numbers || [];
  const match = arr.find((p) => p.phone_number === tw.number);
  if (match) { phoneNumberId = match.phone_number_id || match.id; console.log("✓ phone number already imported:", phoneNumberId); }
  else if (tw.sid && tw.token && tw.number) {
    const imp = await el("POST", "/v1/convai/phone-numbers", { provider: "twilio", phone_number: tw.number, label: "Speed-to-Lead", sid: tw.sid, token: tw.token });
    if (imp.ok) { phoneNumberId = imp.json.phone_number_id || imp.json.id; console.log("✓ imported Twilio number:", phoneNumberId); }
    else { console.error("✗ import number failed", imp.status, JSON.stringify(imp.json).slice(0, 500)); console.error("  Import it manually in ElevenLabs → Phone Numbers, then set ELEVENLABS_PHONE_NUMBER_ID."); }
  } else console.error("✗ no Twilio creds to import a number");
}

// 3) Wire into all businesses + turn dry-run OFF
if (sbUrl && sbKey && agentId) {
  const patch = { default_agent_id: agentId, dry_run: false, ...(phoneNumberId ? { elevenlabs_phone_number_id: phoneNumberId } : {}), ...(voiceId ? { elevenlabs_voice_id: voiceId } : {}) };
  const r = await fetch(`${sbUrl}/rest/v1/organizations?id=not.is.null`, { method: "PATCH", headers: { ...sbH, Prefer: "return=representation" }, body: JSON.stringify(patch) });
  const j = await r.json().catch(() => []);
  console.log(`✓ updated ${Array.isArray(j) ? j.length : "?"} business(es): agent_id + phone_number_id set, dry_run OFF`);
}

// 4) Optional real test call
if (testTo && phoneNumberId) {
  console.log(`\nPlacing a REAL test call to ${testTo} ...`);
  const r = await el("POST", "/v1/convai/twilio/outbound-call", {
    agent_id: agentId, agent_phone_number_id: phoneNumberId, to_number: testTo,
    conversation_initiation_client_data: { dynamic_variables: { lead_id: "test", lead_name: "Shivam", lead_first_name: "Shivam", lead_email: "shivam@example.com", service: "roof repair", lead_issue: "roof leaking after a storm", business_name: "Apex", appointment_noun: "free inspection", timezone: "Asia/Kolkata" } },
  });
  console.log(r.ok ? "✓ call request accepted:" : `✗ call failed (HTTP ${r.status}):`, JSON.stringify(r.json).slice(0, 600));
  if (!r.ok) console.log("  Common causes: Twilio trial (verify the number), India geo-permission disabled in Twilio Voice settings, or ElevenLabs plan limits.");
} else if (testTo) {
  console.log("\n(skipped test call — no phone_number_id)");
}

console.log("\nDone.\n");
