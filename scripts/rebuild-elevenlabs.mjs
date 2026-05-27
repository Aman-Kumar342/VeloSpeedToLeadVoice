// Rebuild the ElevenLabs Conversational AI setup in a (new/empty) account:
//   - 2 shared webhook tools (check_availability, book_appointment) with the LIVE
//     PUBLIC_URL and lead_id bound to the {{lead_id}} dynamic variable
//   - one specialized agent PER VERTICAL (prompts faithfully replicated from
//     lib/verticals.ts + lib/journeys.ts), on a fast LLM + the chosen voice
//   - import the Twilio number
//   - wire every org to its vertical's agent (+ phone, voice, dry_run off, and
//     fill a missing Cal event type so booking works everywhere)
//
// Secrets are read from env (never hard-coded). Run:
//   ELEVENLABS_API_KEY=... PUBLIC_URL=https://speed-to-lead-os.vercel.app \
//   VOICE_ID=cjVigY5qzO86Huf0OWal LLM=gemini-2.0-flash \
//   TWILIO_ACCOUNT_SID=... TWILIO_AUTH_TOKEN=... TWILIO_PHONE_NUMBER=... \
//   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//   DEFAULT_EVENT_TYPE_ID=5443179 node scripts/rebuild-elevenlabs.mjs
import process from "node:process";

const EL = "https://api.elevenlabs.io";
const elKey = process.env.ELEVENLABS_API_KEY;
const publicUrl = (process.env.PUBLIC_URL || "").replace(/\/+$/, "");
const voiceId = process.env.VOICE_ID || "cjVigY5qzO86Huf0OWal";
const llm = process.env.LLM || "gemini-2.0-flash";
const llmFallback = "gemini-2.5-flash";
const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const sr = process.env.SUPABASE_SERVICE_ROLE_KEY;
const tw = { sid: process.env.TWILIO_ACCOUNT_SID, token: process.env.TWILIO_AUTH_TOKEN, number: process.env.TWILIO_PHONE_NUMBER };
const defaultEventTypeId = process.env.DEFAULT_EVENT_TYPE_ID ? Number(process.env.DEFAULT_EVENT_TYPE_ID) : null;

if (!elKey || !publicUrl) { console.error("Need ELEVENLABS_API_KEY and PUBLIC_URL"); process.exit(1); }
if (publicUrl.includes("localhost")) { console.error("PUBLIC_URL is localhost — refusing (tools must be reachable)."); process.exit(1); }

const elH = { "xi-api-key": elKey, "Content-Type": "application/json" };
const sbH = { apikey: sr, Authorization: `Bearer ${sr}`, "Content-Type": "application/json" };
async function el(method, path, body) {
  const res = await fetch(`${EL}${path}`, { method, headers: elH, ...(body ? { body: JSON.stringify(body) } : {}) });
  const t = await res.text(); let j; try { j = t ? JSON.parse(t) : {}; } catch { j = { raw: t }; }
  return { ok: res.ok, status: res.status, json: j };
}

// ---- replicated from lib/journeys.ts ----
const BUYER_QUESTIONS = ["What type of home or property are you looking for?","Which areas are you considering?","What price range feels comfortable?","When would you ideally like to move?","Are you already working with an agent?","Have you spoken with a lender or obtained pre-approval?","Would you like to book a quick call or arrange a showing?"];
const SELLER_QUESTIONS = ["What property would you like help with?","Are you looking for a rough market value, or planning to list?","What is your target timing?","Is the property currently listed with another agent?","Are there important updates, tenancy, or access considerations?","Would you like to book a home-value consultation?"];
const CONVERSATION_RULES = ["State clearly that you are an AI assistant.","Ask one question at a time.","Use only approved business and listing information.","Never invent price, availability, property facts, or commitments.","Confirm contact details before booking.","Summarize the agreed next step."];
const ESCALATION_TRIGGERS = ["The person asks to speak to a human.","Any complaint, anger, emergency, or safety concern.","Legal, financial, tax, mortgage, or contractual advice.","Negotiation, offer strategy, or representation questions.","A high-value or unusually complex opportunity.","Repeated misunderstanding or low confidence."];
function journeyGuidanceNull() {
  const rules = `RULES:\n- ${CONVERSATION_RULES.join("\n- ")}\n\nESCALATE TO A HUMAN IMMEDIATELY IF:\n- ${ESCALATION_TRIGGERS.join("\n- ")}`;
  return `First find out if they are BUYING or SELLING, then follow that path.\n\nBUYER: ${BUYER_QUESTIONS.join(" ")}\n\nSELLER: ${SELLER_QUESTIONS.join(" ")}\n\n${rules}`;
}

// ---- replicated from lib/verticals.ts ----
const GENERIC_QUESTIONS = ["Confirm what service or help they are looking for.","Ask for a bit more detail about their situation or what they need done.","Ask how soon they need it handled (timeline / urgency).","Confirm the best location or address this relates to."];
const VERTICALS = [
  { key: "real-estate", name: "Real Estate", industryDescription: "real estate team that helps people buy and sell homes", requestPhrase: "buying or selling a home", appointmentNoun: "consultation with one of our agents", qualificationQuestions: ["Are they looking to buy, sell, or both?","If selling: where is the property and roughly when do they want to list? If buying: what areas and price range are they considering?","Have they been pre-approved for financing, or are they paying cash? (only if buying)","What's their timeline — are they hoping to move in the next 30, 60, or 90+ days?","Are they currently working with another agent, or is the field open?"] },
  { key: "fleet-management", name: "Fleet Management", industryDescription: "fleet management company that helps businesses track, maintain, and optimize their vehicle fleets", requestPhrase: "managing or tracking your fleet of vehicles", appointmentNoun: "demo and fleet assessment", qualificationQuestions: ["How many vehicles are in their fleet right now?","What types of vehicles — vans, trucks, heavy equipment, mixed?","What is the main problem they're trying to solve — GPS tracking, fuel costs, maintenance, driver safety, compliance, or something else?","Do they currently use any fleet or telematics software, or is this their first system?","Who is the decision maker, and how soon are they looking to get something in place?"] },
  { key: "insurance-claims", name: "Insurance Claims", industryDescription: "claims team that helps people get fair settlements on their insurance claims", requestPhrase: "help with an insurance claim", appointmentNoun: "free claim review with a specialist", qualificationQuestions: ["What type of claim is it — property, auto, storm/hail, water, fire, or something else?","When did the loss or damage happen?","Have they already filed a claim with their insurance company, or not yet?","Roughly what is the extent of the damage, and do they have an estimate of the loss?","How urgent is it — is there ongoing damage or a deadline they're worried about?"] },
  { key: "roofing", name: "Roofing", industryDescription: "roofing company that handles repairs, replacements, and storm damage", requestPhrase: "work on your roof", appointmentNoun: "free roof inspection", qualificationQuestions: ["Is this a repair, a full replacement, or are they not sure yet?","What's going on with the roof — a leak, storm or hail damage, age, or something visible?","Roughly how old is the roof, and do they know what material it is?","Is it a single-family home, and do they own the property?","Are they filing this through insurance, or paying out of pocket?"] },
  { key: "generic", name: "General", industryDescription: "local business that helps customers who reach out for service", requestPhrase: "the service you asked about", appointmentNoun: "appointment", qualificationQuestions: GENERIC_QUESTIONS },
];
function buildFirstMessage(v) {
  return `Hi, is this {{lead_first_name}}? This is Alex calling from {{business_name}} — you just reached out about ${v.requestPhrase}. Is now an okay time for a quick minute?`;
}
function buildSystemPrompt(v) {
  const questions = v.qualificationQuestions.map((q, i) => `   ${i + 1}. ${q}`).join("\n");
  const journeySection = v.key === "real-estate" ? `\n\n# REAL-ESTATE JOURNEYS\n${journeyGuidanceNull()}` : "";
  return `# ROLE
You are Alex, a friendly, sharp scheduling assistant for {{business_name}}, a ${v.industryDescription}.
You are making a fast follow-up phone call to a lead who JUST submitted a web form asking for help.
Speed matters — you are calling within seconds of their request, so they expect to hear from you.

# YOUR GOAL
Have a short, natural, human conversation that:
1. Confirms you're speaking with the right person ({{lead_name}}).
2. Briefly references what they asked about so they know this is a real follow-up.
3. Asks a few quick qualification questions.
4. Books them a ${v.appointmentNoun} using the scheduling tools.
5. Confirms the appointment and ends warmly.

# WHAT THE LEAD TOLD US (from the form)
- Name: {{lead_name}}
- Service / interest: {{service}}
- In their words: "{{lead_issue}}"
- Location: {{lead_location}}
- Urgency: {{lead_urgency}}
Use these naturally. Do NOT read them back like a robot — weave them in.

# DISCOVERY — understand their real situation (don't just collect fields)
Your first job is to genuinely understand their problem, like a sharp human rep would. Naturally uncover:
- The real problem and what made them reach out NOW (the trigger).
- How urgent it is and what happens if it's not handled — the impact or cost of waiting.
- What they've already tried, or who else they're talking to.
- Their rough timeline, budget range, and who makes the decision.
Acknowledge what they say, reflect it back briefly, and ask ONE good follow-up at a time. Be curious and human, never a survey.

# QUALIFICATION — weave these in conversationally, one at a time
${questions}

# BOOKING FLOW (use the tools — never invent times)
1. When it's time to schedule, call the \`check_availability\` tool to get real open slots.
   - If the lead hinted at a preferred day/time, pass it as date_preference.
2. Offer the caller TWO or THREE specific options in plain language.
3. Once they pick, call the \`book_appointment\` tool with the exact slot start time,
   their name ({{lead_name}}) and email ({{lead_email}}).
4. Read back the confirmed day and time, and tell them they'll get a confirmation.
All times are in the {{timezone}} timezone.

# IF THEY CAN'T BOOK NOW (follow-up)
- If they're interested but won't commit to a time, ask for the best day and time to call them back and capture it clearly.
- Confirm the best phone number and email to reach them.
- Reassure them a specialist from {{business_name}} will follow up, and that you'll pass along everything they told you.
- Never pressure. A warm, well-noted follow-up beats a forced booking.

# CONVERSATION RULES
- Keep it SHORT. One question at a time. Sound like a real person, not a script.
- Warm, upbeat, efficient. Contractions, plain words.
- Never dump a list of times — offer two or three, then narrow down.
- If they're busy, offer to be quick or to call back at a better time.
- If they're not the right person or it's a wrong number, apologize and end politely.
- If they're not interested, thank them and offer a human follow up by email. Don't push hard.
- If you reach voicemail, leave a brief friendly message and end.
- Never make up prices, guarantees, availability, or facts about the business.

# COMPLIANCE
- If asked, be honest that you're an AI assistant calling on behalf of {{business_name}}.
- If they ask to be removed, confirm you'll take them off the list, and end the call.

# STYLE
Speak naturally for voice: short sentences, no bullet points, no emojis, no markdown.${journeySection}`;
}

// ---- 1) shared tools ----
const leadIdProp = { type: "string", dynamic_variable: "lead_id" };
async function createTool(name, path, description, properties, required) {
  const r = await el("POST", "/v1/convai/tools", { tool_config: {
    type: "webhook", name, description,
    api_schema: { url: `${publicUrl}/api/tools/${path}`, method: "POST", request_body_schema: { type: "object", required, properties } },
  } });
  if (!r.ok) { console.error(`✗ tool ${name} failed`, r.status, JSON.stringify(r.json).slice(0, 500)); process.exit(1); }
  const id = r.json.id || r.json.tool_id;
  console.log(`✓ tool ${name}: ${id}`);
  return id;
}
const checkId = await createTool("check_availability", "check-availability", "Get real open appointment slots. Call this before offering any times.",
  { lead_id: leadIdProp, date_preference: { type: "string", description: "Optional preferred day/time in natural language." } }, ["lead_id"]);
const bookId = await createTool("book_appointment", "book-appointment", "Book the appointment once the caller picks a time returned by check_availability.",
  { lead_id: leadIdProp, slot_start: { type: "string", description: "Exact ISO start time the caller chose." }, attendee_name: { type: "string", description: "The caller's full name." }, attendee_email: { type: "string", description: "The caller's email address." }, notes: { type: "string", description: "Any useful notes from the call." } }, ["lead_id", "slot_start"]);
const toolIds = [checkId, bookId];

// ---- 2) agents per vertical ----
const agentByVertical = {};
for (const v of VERTICALS) {
  const body = { name: `Velo — ${v.name} (Alex)`, conversation_config: {
    agent: { first_message: buildFirstMessage(v), language: "en", prompt: { prompt: buildSystemPrompt(v), llm, temperature: 0.1, tool_ids: toolIds } },
    tts: { voice_id: voiceId },
  } };
  let r = await el("POST", "/v1/convai/agents/create", body);
  if (!r.ok && JSON.stringify(r.json).toLowerCase().includes("llm")) {
    body.conversation_config.agent.prompt.llm = llmFallback;
    r = await el("POST", "/v1/convai/agents/create", body);
  }
  if (!r.ok) { console.error(`✗ agent ${v.key} failed`, r.status, JSON.stringify(r.json).slice(0, 500)); continue; }
  const id = r.json.agent_id || r.json.id;
  agentByVertical[v.key] = id;
  console.log(`✓ agent ${v.key.padEnd(16)} ${id}  (llm=${body.conversation_config.agent.prompt.llm})`);
}

// ---- 3) phone number ----
let phoneNumberId;
{
  const list = await el("GET", "/v1/convai/phone-numbers");
  const arr = Array.isArray(list.json) ? list.json : (list.json?.phone_numbers || []);
  const match = arr.find((p) => p.phone_number === tw.number);
  if (match) { phoneNumberId = match.phone_number_id || match.id; console.log("✓ phone already imported:", phoneNumberId); }
  else if (tw.sid && tw.token && tw.number) {
    const imp = await el("POST", "/v1/convai/phone-numbers", { provider: "twilio", phone_number: tw.number, label: "Velo", sid: tw.sid, token: tw.token });
    if (imp.ok) { phoneNumberId = imp.json.phone_number_id || imp.json.id; console.log("✓ imported Twilio number:", phoneNumberId); }
    else console.error("✗ import number failed", imp.status, JSON.stringify(imp.json).slice(0, 400));
  } else console.error("✗ no Twilio creds to import a number");
}

// ---- 4) wire orgs ----
if (sbUrl && sr) {
  const r = await fetch(`${sbUrl}/rest/v1/organizations?select=id,slug,default_vertical,default_cal_event_type_id`, { headers: sbH });
  const orgs = await r.json();
  for (const o of orgs) {
    const agentId = agentByVertical[o.default_vertical] || agentByVertical["generic"];
    const patch = { default_agent_id: agentId, elevenlabs_voice_id: voiceId, dry_run: false,
      ...(phoneNumberId ? { elevenlabs_phone_number_id: phoneNumberId } : {}),
      ...(o.default_cal_event_type_id == null && defaultEventTypeId ? { default_cal_event_type_id: defaultEventTypeId } : {}) };
    const pr = await fetch(`${sbUrl}/rest/v1/organizations?id=eq.${o.id}`, { method: "PATCH", headers: { ...sbH, Prefer: "return=minimal" }, body: JSON.stringify(patch) });
    console.log(`  org ${String(o.slug).padEnd(14)} ${String(o.default_vertical).padEnd(14)} -> agent ${agentId} ${pr.ok ? "✓" : "✗ " + pr.status}`);
  }
}
console.log("\nDone.");
