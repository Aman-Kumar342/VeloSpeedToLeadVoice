// Seed curated demo property listings for the demo org.
//   node --env-file=.env.local scripts/seed-listings.mjs
// Uses Supabase REST + Admin API via fetch (no deps, works on Node 20).
// Idempotent: skips if the org already has listings.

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

console.log("\n=== Seeding demo listings ===\n");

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

// 2) Skip if listings already exist for this org.
{
  const existing = await rest(`listings?org_id=eq.${org.id}&select=id`);
  if (!existing.res.ok) {
    console.error("✗ Could not query listings:", existing.text);
    process.exit(1);
  }
  const have = Array.isArray(existing.json) ? existing.json.length : 0;
  if (have > 0) {
    console.log(`Listings already present (${have}) — skipping insert.\n`);
    process.exit(0);
  }
}

// 3) Insert curated listings. Every row shares identical keys (PostgREST bulk rule):
//    build from a base object, then spread overrides.
const base = {
  org_id: org.id,
  external_id: null,
  title: "",
  price: null,
  beds: null,
  baths: null,
  city: "",
  address: "",
  url: "",
  image_url: "",
  video_url: null,
  description: "",
  status: "active",
};

const rows = [
  {
    external_id: "MLS-AUS-1001",
    title: "Modern 3BR Bungalow near South Congress",
    price: 685000,
    beds: 3,
    baths: 2,
    city: "Austin",
    address: "1204 Annie St, Austin, TX 78704",
    url: "https://example.com/listings/aus-1001",
    image_url: "https://images.unsplash.com/photo-1568605114967-8130f3a36994?w=1200&q=80",
    description: "Light-filled 3-bed in 78704 with a renovated kitchen, white-oak floors, and a covered back deck. Walk to SoCo cafes and Lady Bird Lake trails.",
  },
  {
    external_id: "MLS-AUS-1002",
    title: "4BR Family Home in Mueller with Solar",
    price: 829000,
    beds: 4,
    baths: 3,
    city: "Austin",
    address: "2310 Antone St, Austin, TX 78723",
    url: "https://example.com/listings/aus-1002",
    image_url: "https://images.unsplash.com/photo-1576941089067-2de3c901e126?w=1200&q=80",
    description: "Energy-efficient 4-bed in the Mueller community with paid-off solar, a flex office, and a fenced yard steps from the park and weekend farmers market.",
  },
  {
    external_id: "MLS-RR-1003",
    title: "Move-in Ready 3BR in Round Rock",
    price: 459000,
    beds: 3,
    baths: 2.5,
    city: "Round Rock",
    address: "905 Forest Glen Dr, Round Rock, TX 78664",
    url: "https://example.com/listings/rr-1003",
    image_url: "https://images.unsplash.com/photo-1570129477492-45c003edd2be?w=1200&q=80",
    // ONE listing carries a public sample walkthrough video.
    video_url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    description: "Turnkey two-story in a quiet Round Rock cul-de-sac. Open-concept living, updated baths, and a two-car garage. Top-rated schools within a mile.",
  },
  {
    external_id: "MLS-CP-1004",
    title: "Cedar Park 2BR Townhome with Hill Country Views",
    price: 372500,
    beds: 2,
    baths: 2,
    city: "Cedar Park",
    address: "1418 Little Elm Trl, Cedar Park, TX 78613",
    url: "https://example.com/listings/cp-1004",
    image_url: "https://images.unsplash.com/photo-1512917774080-9991f1c4c750?w=1200&q=80",
    description: "Low-maintenance townhome with a sunset-facing balcony, attached garage, and HOA-covered lawn care. Easy commute to the tech corridor.",
  },
  {
    external_id: "MLS-AUS-1005",
    title: "Luxury 5BR Estate in Westlake",
    price: 1875000,
    beds: 5,
    baths: 4.5,
    city: "Austin",
    address: "3700 Pickwick Ln, Austin, TX 78746",
    url: "https://example.com/listings/aus-1005",
    image_url: "https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=1200&q=80",
    description: "Gated Westlake estate with a chef's kitchen, infinity pool, home theater, and Eanes ISD zoning. Floor-to-ceiling glass framing the greenbelt.",
  },
  {
    external_id: "MLS-PF-1006",
    title: "Cozy 3BR Starter Home in Pflugerville",
    price: 398000,
    beds: 3,
    baths: 2,
    city: "Pflugerville",
    address: "608 Speckled Alder Cv, Pflugerville, TX 78660",
    url: "https://example.com/listings/pf-1006",
    image_url: "https://images.unsplash.com/photo-1605276374104-dee2a0ed3cd6?w=1200&q=80",
    description: "Single-story starter with a new roof, smart thermostat, and a covered patio overlooking a generous backyard. Minutes from Stone Hill shopping.",
  },
].map((r) => ({ ...base, ...r }));

const ins = await rest("listings", {
  method: "POST",
  headers: { Prefer: "return=minimal" },
  body: JSON.stringify(rows),
});
if (!ins.res.ok) {
  console.error("✗ Could not insert listings:", ins.text);
  process.exit(1);
}

console.log(`Inserted ${rows.length} listings for ${org.slug}:`);
for (const r of rows) {
  console.log(`  • ${r.title} — $${r.price.toLocaleString()}${r.video_url ? "  [video]" : ""}`);
}
console.log("\n✓ Done.\n");
