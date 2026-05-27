// Seed realistic behavioral demo data for the demo org so the queue / funnel /
// timeline / sparkline look alive: leads spread across intent tiers, plus
// lead_activity events and messages over the last ~14 days.
//   node --env-file=.env.local scripts/seed-behavior.mjs
// Uses Supabase REST + Admin API via fetch (no deps, works on Node 20).
// Idempotent: skips if behavior leads are already seeded for the org.

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const H = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

async function rest(path, opts = {}) {
  const res = await fetch(`${url}/rest/v1/${path}`, { ...opts, headers: { ...H, ...(opts.headers || {}) } });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { res, json, text };
}

const now = Date.now();
const DAY = 86_400_000;
const iso = (msAgo) => new Date(now - msAgo).toISOString();
const daysAgo = (d) => iso(d * DAY);
const hoursAgo = (h) => iso(h * 3_600_000);

// ---- Intent scoring — mirrors lib/intent.ts exactly. ----
function recencyMultiplier(lastActivityAt) {
  if (!lastActivityAt) return 0.6;
  const days = (now - new Date(lastActivityAt).getTime()) / DAY;
  if (days <= 0) return 1;
  return Math.max(0.35, Math.min(1, Math.pow(0.5, days / 7)));
}

function computeIntent({ saved_listings = 0, pages_viewed = 0, visits = 0, last_activity_at = null, replied = false, booked = false, opted_out = false }) {
  const saved = Math.max(0, Math.floor(saved_listings));
  const pages = Math.max(0, Math.floor(pages_viewed));
  const visits_ = Math.max(0, Math.floor(visits));

  let behavioral = 0;
  if (saved > 0) behavioral += Math.min(36, saved * 12);
  if (pages > 0) behavioral += Math.min(20, pages * 2);
  if (visits_ > 0) behavioral += Math.min(24, visits_ * 8);

  let score = behavioral * recencyMultiplier(last_activity_at);
  if (replied) score += 15;
  if (booked) score += 25;
  score = Math.max(0, Math.min(100, Math.round(score)));

  if (opted_out) {
    return { score: Math.min(score, 25), tier: "cold" };
  }
  const tier = score >= 65 ? "hot" : score >= 30 ? "warm" : "cold";
  return { score, tier };
}

console.log("\n=== Seeding behavioral demo data ===\n");

// 1) Find the demo org (slug demo-roofing) or fall back to the first organization.
let org;
{
  const found = await rest("organizations?slug=eq.demo-roofing&select=id,slug,name");
  if (!found.res.ok) {
    console.error("✗ Could not query organizations:", found.text);
    process.exit(1);
  }
  if (Array.isArray(found.json) && found.json.length) {
    org = found.json[0];
  } else {
    const first = await rest("organizations?select=id,slug,name&order=created_at.asc&limit=1");
    if (!first.res.ok || !Array.isArray(first.json) || !first.json.length) {
      console.error("✗ No organizations found. Run scripts/seed.mjs first.");
      process.exit(1);
    }
    org = first.json[0];
  }
  console.log(`Target org -> ${org.slug} (${org.name})`);
}

// 2) Idempotency — skip if behavior leads (tagged via source.type) already exist.
{
  const tagged = await rest(`leads?org_id=eq.${org.id}&source->>type=eq.seed-behavior&select=id`);
  if (!tagged.res.ok) {
    console.error("✗ Could not query leads:", tagged.text);
    process.exit(1);
  }
  if (Array.isArray(tagged.json) && tagged.json.length) {
    console.log(`Behavior leads already present (${tagged.json.length}) — skipping.\n`);
    process.exit(0);
  }
}

// 3) Behavior profiles — chosen so computed tiers land hot / warm / cold.
const profiles = [
  {
    name: "Olivia Carter", first_name: "Olivia", phone: "+15125550142", email: "olivia.carter@example.com",
    property_interest: "Austin 3BR", budget: "$650k–$750k",
    saved_listings: 3, pages_viewed: 14, visits: 2, last_activity_at: hoursAgo(3),
    replied: true, booked: false, sequence_key: "speed_to_lead", sequence_step: 2,
  },
  {
    name: "Daniel Okafor", first_name: "Daniel", phone: "+15125550178", email: "daniel.okafor@example.com",
    property_interest: "Westlake 5BR", budget: "$1.5M–$2M",
    saved_listings: 3, pages_viewed: 11, visits: 1, last_activity_at: hoursAgo(20),
    replied: true, booked: false, sequence_key: "speed_to_lead", sequence_step: 1,
  },
  {
    name: "Sophia Nguyen", first_name: "Sophia", phone: "+15125550195", email: "sophia.nguyen@example.com",
    property_interest: "Round Rock 3BR", budget: "$420k–$480k",
    saved_listings: 2, pages_viewed: 7, visits: 1, last_activity_at: daysAgo(2),
    replied: false, booked: false, sequence_key: "speed_to_lead", sequence_step: 1,
  },
  {
    name: "Marcus Bell", first_name: "Marcus", phone: "+15125550210", email: "marcus.bell@example.com",
    property_interest: "Cedar Park 2BR", budget: "$350k–$400k",
    saved_listings: 2, pages_viewed: 5, visits: 1, last_activity_at: daysAgo(2),
    replied: false, booked: false, sequence_key: "nurture", sequence_step: 1,
  },
  {
    name: "Emma Rodriguez", first_name: "Emma", phone: "+15125550234", email: "emma.rodriguez@example.com",
    property_interest: "Pflugerville 3BR", budget: "$380k–$420k",
    saved_listings: 0, pages_viewed: 3, visits: 0, last_activity_at: daysAgo(11),
    replied: false, booked: false, sequence_key: "nurture", sequence_step: 2,
  },
  {
    name: "James Whitfield", first_name: "James", phone: "+15125550261", email: "james.whitfield@example.com",
    property_interest: "Mueller 4BR", budget: "$780k–$850k",
    saved_listings: 0, pages_viewed: 2, visits: 0, last_activity_at: daysAgo(13),
    replied: false, booked: false, sequence_key: "nurture", sequence_step: 3,
  },
];

// 4) Build lead rows — every row shares identical keys (PostgREST bulk rule).
const leadBase = {
  org_id: org.id,
  name: "",
  first_name: "",
  phone: "",
  phone_valid: true,
  email: "",
  vertical: "real-estate",
  consent: true,
  status: "received",
  property_interest: null,
  budget: null,
  saved_listings: 0,
  pages_viewed: 0,
  visits: 0,
  last_activity_at: null,
  intent_score: 0,
  intent_tier: "cold",
  preferred_channel: "text",
  opted_out: false,
  sequence_key: "speed_to_lead",
  sequence_step: 0,
  sequence_paused: false,
  next_touch_at: hoursAgo(-2), // due ~2h from now → visible in the queue
  booked: false,
  source: { type: "seed-behavior" },
  created_at: daysAgo(14),
};

const leadRows = profiles.map((p) => {
  const { score, tier } = computeIntent(p);
  return {
    ...leadBase,
    name: p.name,
    first_name: p.first_name,
    phone: p.phone,
    email: p.email,
    property_interest: p.property_interest,
    budget: p.budget,
    saved_listings: p.saved_listings,
    pages_viewed: p.pages_viewed,
    visits: p.visits,
    last_activity_at: p.last_activity_at,
    intent_score: score,
    intent_tier: tier,
    sequence_key: p.sequence_key,
    sequence_step: p.sequence_step,
    created_at: daysAgo(14),
    _profile: p, // local-only; stripped before insert
  };
});

const insertLeadRows = leadRows.map(({ _profile, ...row }) => row);
const insLeads = await rest("leads", {
  method: "POST",
  headers: { Prefer: "return=representation" },
  body: JSON.stringify(insertLeadRows),
});
if (!insLeads.res.ok) {
  console.error("✗ Could not insert behavior leads:", insLeads.text);
  process.exit(1);
}
const inserted = Array.isArray(insLeads.json) ? insLeads.json : [];
// Map inserted ids back to profiles by email (stable unique key).
const idByEmail = new Map(inserted.map((l) => [l.email, l.id]));
console.log(`Inserted ${inserted.length} behavior leads.`);

// 5) lead_activity events spread across the last 14 days.
const activityBase = {
  org_id: org.id,
  lead_id: null,
  type: "page_view",
  listing_id: null,
  detail: {},
  occurred_at: daysAgo(7),
};

const activityRows = [];
for (const lr of leadRows) {
  const leadId = idByEmail.get(lr.email);
  if (!leadId) continue;
  const p = lr._profile;

  // page_view events (spread back from last activity).
  const pageCount = Math.min(p.pages_viewed, 6);
  for (let i = 0; i < pageCount; i++) {
    activityRows.push({
      ...activityBase, lead_id: leadId, type: "page_view",
      listing_id: `MLS-${1001 + (i % 6)}`,
      detail: { path: `/listings/mls-${1001 + (i % 6)}` },
      occurred_at: iso((i + 1) * DAY + Math.floor(Math.random() * DAY)),
    });
  }
  // saved_listing events.
  for (let i = 0; i < p.saved_listings; i++) {
    activityRows.push({
      ...activityBase, lead_id: leadId, type: "saved_listing",
      listing_id: `MLS-${1001 + i}`,
      detail: { listing: `MLS-${1001 + i}` },
      occurred_at: iso((i + 1) * (DAY / 2) + Math.floor(Math.random() * DAY)),
    });
  }
  // visit (site visit) events.
  for (let i = 0; i < p.visits; i++) {
    activityRows.push({
      ...activityBase, lead_id: leadId, type: "visit",
      listing_id: `MLS-${1001 + i}`,
      detail: { kind: "site_visit" },
      occurred_at: iso((i + 1) * DAY),
    });
  }
  // reply event for engaged leads.
  if (p.replied) {
    activityRows.push({
      ...activityBase, lead_id: leadId, type: "reply",
      detail: { channel: "text", text: "Yes, still looking — what's the soonest you can show it?" },
      occurred_at: p.last_activity_at,
    });
  }
}

if (activityRows.length) {
  const insAct = await rest("lead_activity", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(activityRows) });
  if (!insAct.res.ok) {
    console.error("✗ Could not insert lead_activity:", insAct.text);
    process.exit(1);
  }
}
console.log(`Inserted ${activityRows.length} lead_activity events.`);

// 6) messages — a few outbound touches per lead + one inbound reply for engaged ones.
const msgBase = {
  org_id: org.id,
  lead_id: null,
  channel: "text",
  direction: "outbound",
  subject: null,
  body: "",
  status: "sent",
  provider_id: null,
  idempotency_key: null,
  meta: {},
  created_at: daysAgo(7),
};

const msgRows = [];
for (const lr of leadRows) {
  const leadId = idByEmail.get(lr.email);
  if (!leadId) continue;
  const p = lr._profile;
  const first = p.first_name;

  // Outbound text (speed-to-lead).
  msgRows.push({
    ...msgBase, lead_id: leadId, channel: "text", direction: "outbound", status: "sent",
    body: `Hi ${first}, it's Alex with the team — saw you were looking at homes in ${p.property_interest.split(" ")[0]}. Want me to line up a few that fit ${p.budget}?`,
    idempotency_key: `seed-${leadId}-t1`,
    created_at: daysAgo(13),
  });
  // Outbound email follow-up (simulated to show dry-run parity in the timeline).
  msgRows.push({
    ...msgBase, lead_id: leadId, channel: "email", direction: "outbound", status: "simulated",
    subject: `${first}, 3 homes in ${p.property_interest.split(" ")[0]} you'll want to see`,
    body: `Hi ${first},\n\nHand-picked a few listings in your range (${p.budget}). Reply and I'll set up tours this week.\n\n— Alex`,
    idempotency_key: `seed-${leadId}-e1`,
    created_at: daysAgo(9),
  });
  // Engaged leads: outbound voice + an inbound reply.
  if (p.replied) {
    msgRows.push({
      ...msgBase, lead_id: leadId, channel: "voice", direction: "outbound", status: "sent",
      body: "Outbound call — left a voicemail with two showing windows.",
      idempotency_key: `seed-${leadId}-v1`,
      created_at: daysAgo(4),
    });
    msgRows.push({
      ...msgBase, lead_id: leadId, channel: "text", direction: "inbound", status: "replied",
      body: "Yes, still looking — what's the soonest you can show it?",
      created_at: p.last_activity_at,
    });
  }
}

if (msgRows.length) {
  const insMsg = await rest("messages", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(msgRows) });
  if (!insMsg.res.ok) {
    console.error("✗ Could not insert messages:", insMsg.text);
    process.exit(1);
  }
}
console.log(`Inserted ${msgRows.length} messages.`);

// 7) Summary by tier.
const byTier = { hot: 0, warm: 0, cold: 0 };
for (const lr of leadRows) byTier[lr.intent_tier]++;
console.log("\nLeads by intent tier:");
for (const lr of leadRows) {
  console.log(`  • ${lr.name.padEnd(20)} ${String(lr.intent_score).padStart(3)}  ${lr.intent_tier.toUpperCase()}  (${lr.property_interest})`);
}
console.log(`\n  hot: ${byTier.hot}   warm: ${byTier.warm}   cold: ${byTier.cold}`);
console.log("\n✓ Done.\n");
