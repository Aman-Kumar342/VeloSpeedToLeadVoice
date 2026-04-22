import type { Channel, IntentTier } from "./types";

/**
 * Code-defined follow-up cadences (the "multi-agent" sequences). Each tier maps
 * to a sequence; the scheduler walks the steps, gating voice behind intent and
 * deferring for quiet hours. Templates render with lead/org variables.
 */

export type SequenceKey = "speed_to_lead" | "nurture" | "reactivation";

export interface Step {
  offsetMinutes: number; // from sequence start (lead enrollment / created_at)
  channel: Channel;
  label: string;
  template: string; // body; {{first_name}} {{location}} {{agent}} {{business_name}}
  subject?: string; // email only
  minIntent?: number; // gate (voice steps); skipped if lead intent below this
}

const SPEED_TO_LEAD: Step[] = [
  { offsetMinutes: 1, channel: "text", label: "Speed-to-lead text", template: "Hi {{first_name}}, it's {{agent}} with {{business_name}} — saw you were looking at homes in {{location}}. Want me to send a couple that match? Free for a quick call today?" },
  { offsetMinutes: 5, channel: "voice", label: "Qualify + book call", minIntent: 60, template: "VOICE" },
  { offsetMinutes: 15, channel: "email", subject: "A few {{location}} homes for you, {{first_name}}", label: "Curated matches + booking link", template: "Hi {{first_name}},\n\nHere are a few homes in {{location}} worth a look — plus a link to grab a tour time that works for you.\n\nWhich one should we see first?\n\n{{agent}}\n{{business_name}}" },
  { offsetMinutes: 1440, channel: "text", label: "Showing times", template: "Hi {{first_name}}, I can line up private showings this week. Mornings or afternoons better for you?" },
  { offsetMinutes: 2880, channel: "voice", label: "Second call (new time of day)", minIntent: 60, template: "VOICE" },
  { offsetMinutes: 4320, channel: "email", subject: "Quick walkthrough video", label: "Walkthrough video", template: "Hi {{first_name}},\n\nHere's a quick walkthrough of a place I think you'll love. Want to reserve a private tour?\n\n{{agent}}, {{business_name}}" },
  { offsetMinutes: 7200, channel: "text", label: "Last nudge", template: "Hi {{first_name}}, still want me to keep an eye out for {{location}} homes? A quick yes/no is all I need." },
];

const NURTURE: Step[] = [
  { offsetMinutes: 1, channel: "text", label: "Soft intro", template: "Hi {{first_name}}, it's {{agent}} with {{business_name}}. Saw you were browsing {{location}} — want me to send a few that fit? No rush." },
  { offsetMinutes: 30, channel: "email", subject: "Homes picked for you in {{location}}", label: "Curated matches", template: "Hi {{first_name}},\n\nA few {{location}} listings I thought were worth sharing. If any catch your eye, just reply and I'll set up a look.\n\n{{agent}}, {{business_name}}" },
  { offsetMinutes: 1440, channel: "text", label: "Price-drop nudge", template: "Hi {{first_name}}, a couple of homes in your range just had price updates — want me to send them over?" },
  { offsetMinutes: 4320, channel: "email", subject: "This week in {{location}}", label: "Market + walkthrough", template: "Hi {{first_name}},\n\nHere's what's new in {{location}} this week, plus a short walkthrough video. Want a private tour of any of them?\n\n{{agent}}, {{business_name}}" },
  { offsetMinutes: 7200, channel: "text", label: "Offer a quick call", template: "Hi {{first_name}}, would a quick 10-minute call help narrow things down? Happy to work around your schedule." },
  { offsetMinutes: 11520, channel: "voice", label: "One light call", minIntent: 60, template: "VOICE" },
  { offsetMinutes: 14400, channel: "email", subject: "Want a private showing?", label: "Private showing offer", template: "Hi {{first_name}},\n\nWhenever you're ready, I can arrange a private showing — no pressure. Just say the word.\n\n{{agent}}, {{business_name}}" },
];

const REACTIVATION: Step[] = [
  { offsetMinutes: 2, channel: "text", label: "Re-intro", template: "Hi {{first_name}}, it's {{agent}} with {{business_name}}. Saw you were looking in {{location}} a while back — want a few fresh matches? No rush at all." },
  { offsetMinutes: 4320, channel: "email", subject: "New in {{location}} this week", label: "New this week", template: "Hi {{first_name}},\n\nA few new {{location}} listings hit the market. Want me to keep sending the good ones?\n\n{{agent}}, {{business_name}}" },
  { offsetMinutes: 10080, channel: "text", label: "Must-haves ask", template: "Hi {{first_name}}, what are your 2-3 must-haves? I'll only send homes that actually fit." },
  { offsetMinutes: 30240, channel: "text", label: "Keep sending or pause?", template: "Hi {{first_name}}, want me to keep sending {{location}} homes, or pause for now? Totally fine either way." },
];

export const SEQUENCES: Record<SequenceKey, Step[]> = {
  speed_to_lead: SPEED_TO_LEAD,
  nurture: NURTURE,
  reactivation: REACTIVATION,
};

export function pickSequence(tier: IntentTier): SequenceKey {
  if (tier === "hot") return "speed_to_lead";
  return "nurture"; // warm + cold both nurture; cold simply moves slower / lighter
}

export function getSequence(key: string): Step[] {
  return SEQUENCES[(key as SequenceKey)] ?? SEQUENCES.nurture;
}

export function renderTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_m, k) => vars[k] ?? "");
}
