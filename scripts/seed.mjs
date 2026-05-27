// Seed a ready-to-test account + business + sample leads.
// Run AFTER applying supabase/migrations/0001_init.sql in the Supabase SQL editor:
//   node --env-file=.env.local scripts/seed.mjs
// Uses Supabase REST + Admin API via fetch (no deps, works on Node 20).

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const EMAIL = process.env.SEED_EMAIL || "demo@speedtolead.app";
const PASSWORD = process.env.SEED_PASSWORD || "demolead1234";
const H = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

function migrationHint(bodyText) {
  if (/Could not find the table|does not exist|PGRST205/i.test(bodyText || "")) {
    console.error("\n  → The tables don't exist yet. Open Supabase → SQL Editor, paste");
    console.error("    supabase/migrations/0001_init.sql, click Run, then re-run this script.\n");
  }
}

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

console.log("\n=== Seeding speed-to-lead-os ===\n");

// 1) Confirmed user
let userId;
{
  const res = await fetch(`${url}/auth/v1/admin/users`, { method: "POST", headers: H, body: JSON.stringify({ email: EMAIL, password: PASSWORD, email_confirm: true }) });
  const j = await res.json().catch(() => ({}));
  if (res.ok && j.id) {
    userId = j.id;
    console.log(`Created confirmed user -> ${EMAIL}`);
  } else {
    // Probably already exists — look it up.
    const list = await fetch(`${url}/auth/v1/admin/users?per_page=200`, { headers: H });
    const lj = await list.json().catch(() => ({}));
    userId = (lj.users || []).find((u) => u.email === EMAIL)?.id;
    if (userId) console.log(`User already existed -> ${EMAIL}`);
    else {
      console.error("✗ Could not create or find the user:", j.msg || j.error_description || JSON.stringify(j));
      process.exit(1);
    }
  }
}

// 2) Organization (find or create)
let org;
{
  const found = await rest("organizations?slug=eq.demo-roofing&select=*");
  if (!found.res.ok) {
    console.error("✗ Could not query organizations:", found.text);
    migrationHint(found.text);
    process.exit(1);
  }
  if (Array.isArray(found.json) && found.json.length) {
    org = found.json[0];
    console.log(`Business already existed -> ${org.slug}`);
  } else {
    const ins = await rest("organizations", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        name: "Demo Roofing",
        slug: "demo-roofing",
        business_name: "Demo Roofing",
        timezone: "America/New_York",
        default_vertical: "roofing",
        dry_run: true,
        default_cal_event_type_id: 5443178,
        created_by: userId,
      }),
    });
    if (!ins.res.ok) {
      console.error("✗ Could not create organization:", ins.text);
      migrationHint(ins.text);
      process.exit(1);
    }
    org = Array.isArray(ins.json) ? ins.json[0] : ins.json;
    console.log(`Created business -> demo-roofing (Demo Roofing)`);
  }
}

// 3) Membership
{
  const ins = await rest("org_members", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify({ org_id: org.id, user_id: userId, role: "owner" }),
  });
  if (!ins.res.ok && ins.res.status !== 409) {
    console.error("✗ Could not add membership:", ins.text);
    process.exit(1);
  }
  console.log("Membership ensured (owner)");
}

// 4) Sample leads (only if the org has none yet)
{
  const count = await rest(`leads?org_id=eq.${org.id}&select=id`);
  const have = Array.isArray(count.json) ? count.json.length : 0;
  if (have === 0) {
    const now = Date.now();
    const iso = (m) => new Date(now - m * 60000).toISOString();
    const rows = [
      { name: "Jordan Lee", first_name: "Jordan", phone: "+14155551234", phone_valid: true, email: "jordan@example.com", service: "Roof replacement after hail", issue: "Leak in the bedroom, missing shingles after the storm.", location: "Austin, TX", urgency: "As soon as possible", consent: true, vertical: "roofing", status: "booked", booked: true, appointment_time: "Tuesday, Jul 1 at 3:30 PM", booking_id: "demo-1", call_summary: "Confirmed hail damage, booked inspection.", call_successful: "success", duration_secs: 92, called_at: iso(20), created_at: iso(25) },
      { name: "Priya Shah", first_name: "Priya", phone: "+14155556789", phone_valid: true, email: "priya@example.com", service: "Roof repair", issue: "Couple of cracked tiles, no leak yet.", location: "Round Rock, TX", urgency: "This week", consent: true, vertical: "roofing", status: "called", booked: false, call_summary: "Interested, will confirm a time tomorrow.", call_successful: "success", duration_secs: 65, called_at: iso(120), created_at: iso(125) },
      { name: "Marcus Reed", first_name: "Marcus", phone: "+1555notvalid", phone_valid: false, email: "marcus@example.com", service: "Gutter cleaning", issue: "Gutters overflowing.", location: "Cedar Park, TX", urgency: "This month", consent: true, vertical: "roofing", status: "not_called", call_successful: "invalid_phone:invalid", created_at: iso(180) },
      { name: "Test Lead", first_name: "Test", phone: "+14155550000", phone_valid: true, email: "test@example.com", service: "Roof inspection", issue: "Just researching options.", location: "Pflugerville, TX", urgency: "Just researching", consent: true, vertical: "roofing", status: "simulated", call_successful: "dry_run(org_dry_run)", called_at: iso(5), created_at: iso(6) },
    ].map((r) => ({
      org_id: org.id, source: { type: "seed" },
      first_name: "", phone_valid: true, consent: true, booked: false,
      appointment_time: null, booking_id: null, call_summary: null,
      call_successful: null, duration_secs: null, called_at: null,
      ...r,
    }));
    const ins = await rest("leads", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(rows) });
    if (!ins.res.ok) {
      console.error("✗ Could not insert sample leads:", ins.text);
      process.exit(1);
    }
    console.log(`Inserted ${rows.length} sample leads`);
  } else {
    console.log(`Leads already present (${have}) — skipping sample insert`);
  }
}

console.log("\n✓ Done. Log in at http://localhost:3000/login\n");
console.log(`   Email:    ${EMAIL}`);
console.log(`   Password: ${PASSWORD}`);
console.log(`   Public form: http://localhost:3000/f/demo-roofing\n`);
