import type { Journey } from "./types";

/**
 * Conversation journeys (blueprint §9). Buyer + seller qualification sequences,
 * operating rules, and escalation triggers — the single source of truth wired
 * into BOTH the website chatbot (lib/chat.ts) and the voice agent prompt.
 */

export const BUYER_QUESTIONS = [
  "What type of home or property are you looking for?",
  "Which areas are you considering?",
  "What price range feels comfortable?",
  "When would you ideally like to move?",
  "Are you already working with an agent?",
  "Have you spoken with a lender or obtained pre-approval?",
  "Would you like to book a quick call or arrange a showing?",
];

export const SELLER_QUESTIONS = [
  "What property would you like help with?",
  "Are you looking for a rough market value, or planning to list?",
  "What is your target timing?",
  "Is the property currently listed with another agent?",
  "Are there important updates, tenancy, or access considerations?",
  "Would you like to book a home-value consultation?",
];

export const CONVERSATION_RULES = [
  "State clearly that you are an AI assistant.",
  "Ask one question at a time.",
  "Use only approved business and listing information.",
  "Never invent price, availability, property facts, or commitments.",
  "Confirm contact details before booking.",
  "Summarize the agreed next step.",
];

export const ESCALATION_TRIGGERS = [
  "The person asks to speak to a human.",
  "Any complaint, anger, emergency, or safety concern.",
  "Legal, financial, tax, mortgage, or contractual advice.",
  "Negotiation, offer strategy, or representation questions.",
  "A high-value or unusually complex opportunity.",
  "Repeated misunderstanding or low confidence.",
];

export const TIMEFRAMES = [
  { key: "0-3m", label: "0–3 months", posture: "Priority — speed to a call/showing." },
  { key: "3-6m", label: "3–6 months", posture: "Mid-term nurture; lower activity triggers tasks sooner." },
  { key: "6-12m", label: "6–12 months", posture: "Long-term nurture cadence." },
  { key: "12m+", label: "12+ months", posture: "Light-touch future-buyer follow-up." },
  { key: "unknown", label: "No timeframe", posture: "Flexible plan; tasks from high activity only." },
];

/** Heuristic buyer/seller detection from free text. */
export function detectJourney(text: string): Journey | null {
  const t = (text || "").toLowerCase();
  if (/\b(sell|selling|list my|home value|valuation|market value|what.*worth|appraisal)\b/.test(t)) return "seller";
  if (/\b(buy|buying|looking for|searching|find a home|house hunt|tour|showing|listings?)\b/.test(t)) return "buyer";
  return null;
}

/** Prompt fragment for a journey, used by both chatbot + voice. */
export function journeyGuidance(journey: Journey | null | undefined): string {
  const rules = `RULES:\n- ${CONVERSATION_RULES.join("\n- ")}\n\nESCALATE TO A HUMAN IMMEDIATELY IF:\n- ${ESCALATION_TRIGGERS.join("\n- ")}`;
  if (journey === "seller") {
    return `SELLER PATH — cover these conversationally, one at a time:\n${SELLER_QUESTIONS.map((q, i) => `${i + 1}. ${q}`).join("\n")}\n\n${rules}`;
  }
  if (journey === "buyer") {
    return `BUYER PATH — cover these conversationally, one at a time:\n${BUYER_QUESTIONS.map((q, i) => `${i + 1}. ${q}`).join("\n")}\n\n${rules}`;
  }
  return `First find out if they are BUYING or SELLING, then follow that path.\n\nBUYER: ${BUYER_QUESTIONS.join(" ")}\n\nSELLER: ${SELLER_QUESTIONS.join(" ")}\n\n${rules}`;
}
