import { journeyGuidance } from "./journeys";
import type { Vertical, VerticalKey } from "./types";

/**
 * Per-vertical config + the shared prompt builder.
 * {{double_braces}} are ElevenLabs dynamic variables, filled per call.
 */

export const DYNAMIC_VARIABLES = [
  "lead_name",
  "lead_first_name",
  "lead_phone",
  "lead_email",
  "service",
  "lead_issue",
  "lead_location",
  "lead_urgency",
  "business_name",
  "appointment_noun",
  "timezone",
];

const GENERIC_QUESTIONS = [
  "Confirm what service or help they are looking for.",
  "Ask for a bit more detail about their situation or what they need done.",
  "Ask how soon they need it handled (timeline / urgency).",
  "Confirm the best location or address this relates to.",
];

export const VERTICALS: Vertical[] = [
  {
    key: "real-estate",
    name: "Real Estate",
    displayName: "Real Estate",
    matchKeywords: ["real estate", "realtor", "buy", "buying", "sell", "selling", "home", "house", "property", "listing", "mortgage", "rent", "apartment", "condo"],
    industryDescription: "real estate team that helps people buy and sell homes",
    requestPhrase: "buying or selling a home",
    appointmentNoun: "consultation with one of our agents",
    qualificationQuestions: [
      "Are they looking to buy, sell, or both?",
      "If selling: where is the property and roughly when do they want to list? If buying: what areas and price range are they considering?",
      "Have they been pre-approved for financing, or are they paying cash? (only if buying)",
      "What's their timeline — are they hoping to move in the next 30, 60, or 90+ days?",
      "Are they currently working with another agent, or is the field open?",
    ],
  },
  {
    key: "fleet-management",
    name: "Fleet Management",
    displayName: "Fleet Management",
    matchKeywords: ["fleet", "fleets", "trucks", "truck", "vehicles", "vehicle", "gps", "telematics", "tracking", "dispatch", "logistics", "drivers", "maintenance"],
    industryDescription: "fleet management company that helps businesses track, maintain, and optimize their vehicle fleets",
    requestPhrase: "managing or tracking your fleet of vehicles",
    appointmentNoun: "demo and fleet assessment",
    qualificationQuestions: [
      "How many vehicles are in their fleet right now?",
      "What types of vehicles — vans, trucks, heavy equipment, mixed?",
      "What is the main problem they're trying to solve — GPS tracking, fuel costs, maintenance, driver safety, compliance, or something else?",
      "Do they currently use any fleet or telematics software, or is this their first system?",
      "Who is the decision maker, and how soon are they looking to get something in place?",
    ],
  },
  {
    key: "insurance-claims",
    name: "Insurance Claims",
    displayName: "Insurance Claims",
    matchKeywords: ["insurance", "claim", "claims", "damage", "accident", "adjuster", "policy", "flood", "fire", "storm", "hail", "water damage", "public adjuster"],
    industryDescription: "claims team that helps people get fair settlements on their insurance claims",
    requestPhrase: "help with an insurance claim",
    appointmentNoun: "free claim review with a specialist",
    qualificationQuestions: [
      "What type of claim is it — property, auto, storm/hail, water, fire, or something else?",
      "When did the loss or damage happen?",
      "Have they already filed a claim with their insurance company, or not yet?",
      "Roughly what is the extent of the damage, and do they have an estimate of the loss?",
      "How urgent is it — is there ongoing damage or a deadline they're worried about?",
    ],
  },
  {
    key: "roofing",
    name: "Roofing",
    displayName: "Roofing & Exteriors",
    matchKeywords: ["roof", "roofing", "shingle", "shingles", "gutter", "gutters", "siding", "leak", "storm damage", "hail", "replacement", "repair", "exterior"],
    industryDescription: "roofing company that handles repairs, replacements, and storm damage",
    requestPhrase: "work on your roof",
    appointmentNoun: "free roof inspection",
    qualificationQuestions: [
      "Is this a repair, a full replacement, or are they not sure yet?",
      "What's going on with the roof — a leak, storm or hail damage, age, or something visible?",
      "Roughly how old is the roof, and do they know what material it is?",
      "Is it a single-family home, and do they own the property?",
      "Are they filing this through insurance, or paying out of pocket?",
    ],
  },
  {
    key: "generic",
    name: "General",
    displayName: "Local Business",
    matchKeywords: [],
    industryDescription: "local business that helps customers who reach out for service",
    requestPhrase: "the service you asked about",
    appointmentNoun: "appointment",
    qualificationQuestions: GENERIC_QUESTIONS,
  },
];

const BY_KEY: Record<string, Vertical> = Object.fromEntries(VERTICALS.map((v) => [v.key, v]));
const GENERIC = BY_KEY.generic;

export function getVertical(key: string | undefined | null): Vertical {
  return (key && BY_KEY[key]) || GENERIC;
}

export function resolveVertical(opts: { service?: string; hint?: string }): Vertical {
  const explicit = String(opts.hint || "").trim().toLowerCase();
  if (explicit && BY_KEY[explicit]) return BY_KEY[explicit];

  const haystack = String(opts.service || "").toLowerCase();
  if (haystack.trim()) {
    let best: Vertical | null = null;
    let bestScore = 0;
    for (const v of VERTICALS) {
      if (v.key === "generic") continue;
      const score = v.matchKeywords.reduce((acc, kw) => (haystack.includes(kw) ? acc + 1 : acc), 0);
      if (score > bestScore) {
        best = v;
        bestScore = score;
      }
    }
    if (best) return best;
  }
  return GENERIC;
}

export function buildFirstMessage(v: Vertical): string {
  return (
    `Hi, is this {{lead_first_name}}? This is Alex calling from {{business_name}} — ` +
    `you just reached out about ${v.requestPhrase}. Is now an okay time for a quick minute?`
  );
}

export function buildSystemPrompt(v: Vertical): string {
  const questions = v.qualificationQuestions.map((q, i) => `   ${i + 1}. ${q}`).join("\n");
  // Real-estate calls branch buyer vs. seller and escalate to a human on the
  // blueprint's trigger list. Appended only for real-estate so other verticals
  // and the {{dynamic_variables}} stay untouched.
  const journeySection =
    v.key === "real-estate" ? `\n\n# REAL-ESTATE JOURNEYS\n${journeyGuidance(null)}` : "";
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

export function dynamicVariablesFor(
  lead: { name: string; first_name: string; phone: string; email: string; service: string; issue: string; location: string; urgency: string; vertical: VerticalKey },
  businessName: string,
  timezone: string,
): Record<string, string> {
  const v = getVertical(lead.vertical);
  return {
    lead_id: lead && (lead as { id?: string }).id ? String((lead as { id?: string }).id) : "",
    lead_name: lead.name || "there",
    lead_first_name: lead.first_name || "there",
    lead_phone: lead.phone,
    lead_email: lead.email,
    service: lead.service || v.displayName,
    lead_issue: lead.issue || "No details provided.",
    lead_location: lead.location || "not provided",
    lead_urgency: lead.urgency || "not specified",
    business_name: businessName || "our team",
    appointment_noun: v.appointmentNoun,
    timezone,
  };
}
