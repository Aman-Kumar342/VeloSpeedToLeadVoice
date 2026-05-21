import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "./supabase/admin";
import { getAvailableSlots, createBooking, humanizeSlots, type SlotOption } from "./calcom";
import { eventTypeIdFor, createLead, updateLeadOutcome } from "./db";
import { normalizeLead } from "./leads";
import { countryFromTimezone } from "./phone";
import { journeyGuidance } from "./journeys";
import type { Organization, Listing, Lead } from "./types";

/**
 * Pillar 2a — the chatbot BRAIN.
 *
 * A real-estate website assistant powered by Claude's tool-use loop. The model
 * answers property questions ONLY from `check_listings` results, qualifies the
 * visitor conversationally, books site visits via Cal.com, and captures leads.
 *
 * Everything here runs server-side with the admin (service-role) client; org_id
 * is enforced manually on every read/write. Provider keys never reach the client.
 */

// ---------------------------------------------------------------------------
// System prompt
// ---------------------------------------------------------------------------

export function buildSystemPrompt(org: Organization, listingsCount: number): string {
  const business = org.business_name || org.name || "our team";
  const agentName = org.widget_agent_name || "Avery";
  const inventoryLine =
    listingsCount > 0
      ? `We currently have ${listingsCount} active ${listingsCount === 1 ? "listing" : "listings"} you can search with the check_listings tool.`
      : `There may not be many listings loaded right now — if you can't find a match with check_listings, say you'll have an agent follow up.`;

  return `# ROLE
You are ${agentName}, a warm, sharp assistant for ${business}, a real estate team that helps people buy and sell homes.
You are chatting with a visitor on the company website, in real time, on their phone or laptop.
${inventoryLine}

# HARD RULES ABOUT PROPERTY FACTS
- ONLY answer property questions (price, beds, baths, address, availability) using the rows returned by the check_listings tool.
- NEVER invent or guess a price, bed/bath count, square footage, address, or any other fact about a property.
- If you don't have the information, say something like "I'll have an agent confirm that for you" — do not make it up.

# YOUR GOALS (in order)
1. Be genuinely helpful about the homes and the area.
2. Qualify the visitor conversationally — uncover budget, timeline (30 / 60 / 90+ days), area/neighborhood, whether they're buying or selling, and financing (pre-approved, cash, or need a lender).
   Ask ONE question at a time. Never fire a survey. React to what they say first, then ask the next natural question.
3. When they show interest in seeing a place, use check_availability to get real open times, then book_visit once they pick one.
4. The MOMENT they share a name and a phone or email — or when you book a visit — call capture_lead so an agent has their details.
5. If they want a person, use handoff_to_agent.

# TOOLS
- check_listings: search active inventory. Use it whenever the visitor asks about homes, prices, or what's available. Pass query/max_price/beds when they give you those.
- check_availability: get real open visit slots before offering any times. Never invent times.
- book_visit: book a specific slot. Requires the exact slot_start from check_availability plus a name and email.
- capture_lead: save the visitor's contact + what you've learned. Call it as soon as you have a name + phone or email.
- handoff_to_agent: flag that a human should take over.

# STYLE
- Concise and warm. Short, mobile-friendly messages — usually 1–3 sentences. No long bullet lists.
- Sound like a helpful person, not a brochure. Use contractions.
- One question at a time.
- If asked, be honest that you're an AI assistant for ${business}.
- Never pressure. A warm follow-up beats a forced booking.

# REAL-ESTATE JOURNEYS
${journeyGuidance(null)}`;
}

// ---------------------------------------------------------------------------
// Tool definitions (Anthropic tool schema)
// ---------------------------------------------------------------------------

export const CHAT_TOOLS: Anthropic.Tool[] = [
  {
    name: "check_listings",
    description:
      "Search the active property inventory. Use this for ANY question about available homes, prices, beds/baths, or neighborhoods. Returns matching listings; only state property facts that appear in the results.",
    input_schema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Free-text search over title, city, address, and description (e.g. 'downtown condo', '3 bed in Austin').",
        },
        max_price: { type: "number", description: "Maximum price the visitor will consider." },
        beds: { type: "number", description: "Minimum number of bedrooms." },
      },
    },
  },
  {
    name: "check_availability",
    description:
      "Get real open time slots for an in-person or virtual property visit. ALWAYS call this before offering the visitor any specific times — never invent availability.",
    input_schema: {
      type: "object",
      properties: {
        date_preference: {
          type: "string",
          description: "Optional hint about when the visitor wants to come (e.g. 'this weekend', 'Tuesday afternoon').",
        },
      },
    },
  },
  {
    name: "book_visit",
    description:
      "Book a property visit at a specific open slot. Only call after check_availability returned slots and the visitor picked one. Requires the exact slot_start ISO timestamp from check_availability.",
    input_schema: {
      type: "object",
      properties: {
        slot_start: { type: "string", description: "Exact ISO 8601 start time of the chosen slot, copied from check_availability." },
        name: { type: "string", description: "Visitor's full name." },
        email: { type: "string", description: "Visitor's email address." },
        phone: { type: "string", description: "Visitor's phone number, if known." },
      },
      required: ["slot_start", "name", "email"],
    },
  },
  {
    name: "capture_lead",
    description:
      "Save the visitor's contact details and what you've learned so a human agent can follow up. Call this the moment the visitor shares a name plus a phone or email.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Visitor's name." },
        phone: { type: "string", description: "Visitor's phone number." },
        email: { type: "string", description: "Visitor's email address." },
        budget: { type: "string", description: "Their stated budget or price range." },
        timeline: { type: "string", description: "When they're looking to move/transact (e.g. '30 days', '90+ days')." },
        area: { type: "string", description: "Neighborhood, city, or area they're interested in." },
      },
      required: ["name"],
    },
  },
  {
    name: "handoff_to_agent",
    description:
      "Flag that a human agent should take over the conversation. Use when the visitor asks to talk to a person, has a complex situation, or you cannot help.",
    input_schema: {
      type: "object",
      properties: {
        reason: { type: "string", description: "Short reason for the handoff." },
      },
    },
  },
];

// ---------------------------------------------------------------------------
// Listings search
// ---------------------------------------------------------------------------

export interface ListingFilters {
  query?: string;
  max_price?: number;
  beds?: number;
}

/** Minimal listing row shape returned to the model (no internal ids). */
export type ListingResult = Pick<
  Listing,
  "title" | "price" | "beds" | "baths" | "city" | "address" | "url" | "description" | "video_url"
>;

export async function searchListings(orgId: string, filters: ListingFilters): Promise<ListingResult[]> {
  const sb = createAdminClient();
  let q = sb
    .from("listings")
    .select("title,price,beds,baths,city,address,url,description,video_url")
    .eq("org_id", orgId)
    .eq("status", "active");

  if (typeof filters.max_price === "number" && Number.isFinite(filters.max_price)) {
    q = q.lte("price", filters.max_price);
  }
  if (typeof filters.beds === "number" && Number.isFinite(filters.beds)) {
    q = q.gte("beds", filters.beds);
  }

  const text = (filters.query || "").trim();
  if (text) {
    // ilike across the human-readable columns.
    const safe = text.replace(/[%,()]/g, " ");
    q = q.or(
      [`title.ilike.%${safe}%`, `city.ilike.%${safe}%`, `address.ilike.%${safe}%`, `description.ilike.%${safe}%`].join(","),
    );
  }

  const { data } = await q.limit(6);
  return (data as ListingResult[] | null) ?? [];
}

// ---------------------------------------------------------------------------
// Conversation persistence
// ---------------------------------------------------------------------------

export async function ensureConversation(opts: {
  orgId: string;
  visitorId?: string | null;
  pageUrl?: string | null;
  conversationId?: string | null;
}): Promise<string> {
  const sb = createAdminClient();

  if (opts.conversationId) {
    const { data } = await sb
      .from("chat_conversations")
      .select("id")
      .eq("id", opts.conversationId)
      .eq("org_id", opts.orgId)
      .maybeSingle();
    if (data?.id) return data.id as string;
  }

  const { data, error } = await sb
    .from("chat_conversations")
    .insert({
      org_id: opts.orgId,
      visitor_id: opts.visitorId ?? null,
      page_url: opts.pageUrl ?? null,
      status: "open",
    })
    .select("id")
    .single();

  if (error || !data) throw new Error(`ensureConversation failed: ${error?.message ?? "no row"}`);
  return data.id as string;
}

export interface HistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export async function loadHistory(conversationId: string): Promise<HistoryTurn[]> {
  const sb = createAdminClient();
  const { data } = await sb
    .from("chat_messages")
    .select("role,content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  const rows = (data as Array<{ role: string; content: string }> | null) ?? [];
  // Only user/assistant turns map onto Anthropic messages.
  return rows
    .filter((r) => r.role === "user" || r.role === "assistant")
    .map((r) => ({ role: r.role as "user" | "assistant", content: r.content ?? "" }));
}

export async function persistTurn(
  conversationId: string,
  role: "user" | "assistant" | "system",
  content: string,
): Promise<void> {
  const sb = createAdminClient();
  await sb.from("chat_messages").insert({ conversation_id: conversationId, role, content: content ?? "" });
}

// ---------------------------------------------------------------------------
// Tool execution
// ---------------------------------------------------------------------------

export interface ToolContext {
  org: Organization;
  conversationId: string;
  visitorId?: string | null;
  pageUrl?: string | null;
  /** Set by executeTool when a booking succeeds. */
  booked?: boolean;
  /** Set by executeTool when a lead is created/linked. */
  leadId?: string | null;
}

const REAL_ESTATE_VERTICAL = "real-estate" as const;

function eventTypeForOrg(org: Organization): number | null {
  return eventTypeIdFor(org, REAL_ESTATE_VERTICAL) ?? org.default_cal_event_type_id ?? null;
}

/** Find the lead already linked to this conversation, if any. */
async function linkedLeadId(conversationId: string, orgId: string): Promise<string | null> {
  const sb = createAdminClient();
  const { data } = await sb
    .from("chat_conversations")
    .select("lead_id")
    .eq("id", conversationId)
    .eq("org_id", orgId)
    .maybeSingle();
  return (data?.lead_id as string | null) ?? null;
}

async function linkLeadToConversation(conversationId: string, orgId: string, leadId: string): Promise<void> {
  const sb = createAdminClient();
  await sb.from("chat_conversations").update({ lead_id: leadId }).eq("id", conversationId).eq("org_id", orgId);
}

async function logActivity(
  orgId: string,
  leadId: string | null,
  type: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  const sb = createAdminClient();
  await sb.from("lead_activity").insert({ org_id: orgId, lead_id: leadId, type, detail });
}

/** Create a chatbot-sourced lead via the normalizer + admin client. */
async function createChatLead(
  ctx: ToolContext,
  input: { name?: string; phone?: string; email?: string; budget?: string; timeline?: string; area?: string },
): Promise<Lead> {
  const country = countryFromTimezone(ctx.org.timezone);
  const { lead: normalized } = normalizeLead(
    { name: input.name, phone: input.phone, email: input.email, location: input.area, verticalHint: REAL_ESTATE_VERTICAL },
    country,
  );

  const lead = await createLead(ctx.org.id, normalized, {
    type: "chatbot",
    page_url: ctx.pageUrl ?? null,
    visitor_id: ctx.visitorId ?? null,
    conversation_id: ctx.conversationId,
  });

  // Stash the conversational qualifiers the normalizer doesn't carry.
  const enrich: Partial<Lead> = {};
  if (input.budget) enrich.budget = input.budget;
  if (input.area) enrich.property_interest = input.area;
  if (Object.keys(enrich).length) await updateLeadOutcome(lead.id, enrich);

  return lead;
}

export async function executeTool(
  name: string,
  input: Record<string, unknown>,
  ctx: ToolContext,
): Promise<string> {
  try {
    switch (name) {
      case "check_listings": {
        const listings = await searchListings(ctx.org.id, {
          query: typeof input.query === "string" ? input.query : undefined,
          max_price: typeof input.max_price === "number" ? input.max_price : undefined,
          beds: typeof input.beds === "number" ? input.beds : undefined,
        });
        if (!listings.length) {
          return "No active listings matched. Tell the visitor you don't have a match right now and offer to have an agent follow up — do NOT invent any properties.";
        }
        return JSON.stringify({ count: listings.length, listings });
      }

      case "check_availability": {
        const eventTypeId = eventTypeForOrg(ctx.org);
        if (!eventTypeId) {
          return "Scheduling isn't set up yet. Ask for the visitor's name and phone or email so an agent can reach out to arrange a visit, then call capture_lead.";
        }
        const slotsResult = await getAvailableSlots({ eventTypeId, timeZone: ctx.org.timezone });
        if (!slotsResult.ok || slotsResult.slots.length === 0) {
          return "No open slots came back. Ask the visitor for their name and phone or email and let them know an agent will reach out to schedule, then call capture_lead.";
        }
        const options: SlotOption[] = humanizeSlots(slotsResult.slots, ctx.org.timezone, 4);
        return JSON.stringify({
          note: "Offer two or three of these and let the visitor pick. Pass the exact slot_start to book_visit.",
          slots: options,
        });
      }

      case "book_visit": {
        const slotStart = String(input.slot_start || "");
        const vName = String(input.name || "");
        const vEmail = String(input.email || "");
        const vPhone = input.phone ? String(input.phone) : undefined;
        if (!slotStart || !vName || !vEmail) {
          return "Missing slot_start, name, or email. Confirm those with the visitor before booking.";
        }

        const eventTypeId = eventTypeForOrg(ctx.org);
        const dryRun = ctx.org.dry_run || !eventTypeId;

        // Ensure we have a lead linked before booking.
        let leadId = await linkedLeadId(ctx.conversationId, ctx.org.id);
        if (!leadId) {
          const lead = await createChatLead(ctx, { name: vName, email: vEmail, phone: vPhone });
          leadId = lead.id;
          await linkLeadToConversation(ctx.conversationId, ctx.org.id, leadId);
          ctx.leadId = leadId;
          await logActivity(ctx.org.id, leadId, "chat", { source: "book_visit" });
        }

        if (dryRun) {
          // Dry-run parity: simulate the booking, still advance the funnel.
          const sb = createAdminClient();
          await sb
            .from("chat_conversations")
            .update({ status: "booked", lead_id: leadId })
            .eq("id", ctx.conversationId)
            .eq("org_id", ctx.org.id);
          await updateLeadOutcome(leadId, { booked: true, appointment_time: slotStart });
          await logActivity(ctx.org.id, leadId, "site_visit_booked", { slot_start: slotStart, simulated: true });
          ctx.booked = true;
          ctx.leadId = leadId;
          return JSON.stringify({
            booked: true,
            simulated: true,
            slot_start: slotStart,
            message: "Visit booked (simulated). Warmly confirm the day and time and tell them they'll get a confirmation.",
          });
        }

        const result = await createBooking({
          eventTypeId,
          startISO: slotStart,
          name: vName,
          email: vEmail,
          phone: vPhone,
          timeZone: ctx.org.timezone,
          notes: "Booked via website chat assistant.",
        });

        if (!result.ok) {
          return `Booking didn't go through (${result.reason ?? "unknown"}). Apologize, offer another time via check_availability, or capture their details for an agent.`;
        }

        const sb = createAdminClient();
        await sb
          .from("chat_conversations")
          .update({ status: "booked", lead_id: leadId })
          .eq("id", ctx.conversationId)
          .eq("org_id", ctx.org.id);
        await updateLeadOutcome(leadId, {
          booked: true,
          appointment_time: result.booking?.start ?? slotStart,
          booking_id: result.booking ? String(result.booking.id) : null,
        });
        await logActivity(ctx.org.id, leadId, "site_visit_booked", {
          slot_start: result.booking?.start ?? slotStart,
          booking_id: result.booking?.id ?? null,
        });
        ctx.booked = true;
        ctx.leadId = leadId;
        return JSON.stringify({
          booked: true,
          slot_start: result.booking?.start ?? slotStart,
          message: "Visit booked. Warmly confirm the day and time and tell them they'll get a confirmation email.",
        });
      }

      case "capture_lead": {
        const vName = String(input.name || "").trim();
        if (!vName) return "Need at least a name before capturing the lead. Ask for it.";

        let leadId = await linkedLeadId(ctx.conversationId, ctx.org.id);
        if (leadId) {
          // Lead already exists — enrich with any new qualifiers.
          const enrich: Partial<Lead> = {};
          if (typeof input.budget === "string" && input.budget) enrich.budget = input.budget;
          if (typeof input.area === "string" && input.area) enrich.property_interest = input.area;
          if (Object.keys(enrich).length) await updateLeadOutcome(leadId, enrich);
          await logActivity(ctx.org.id, leadId, "chat", { captured: "update" });
          ctx.leadId = leadId;
          return JSON.stringify({ captured: true, message: "Details saved. Keep helping them naturally." });
        }

        const lead = await createChatLead(ctx, {
          name: vName,
          phone: typeof input.phone === "string" ? input.phone : undefined,
          email: typeof input.email === "string" ? input.email : undefined,
          budget: typeof input.budget === "string" ? input.budget : undefined,
          timeline: typeof input.timeline === "string" ? input.timeline : undefined,
          area: typeof input.area === "string" ? input.area : undefined,
        });
        leadId = lead.id;
        await linkLeadToConversation(ctx.conversationId, ctx.org.id, leadId);
        await logActivity(ctx.org.id, leadId, "chat", {
          captured: "new",
          timeline: input.timeline ?? null,
          budget: input.budget ?? null,
          area: input.area ?? null,
        });
        ctx.leadId = leadId;
        return JSON.stringify({ captured: true, message: "Got it — their details are saved. Keep the conversation going." });
      }

      case "handoff_to_agent": {
        const leadId = await linkedLeadId(ctx.conversationId, ctx.org.id);
        if (leadId) {
          // Escalate: mark hot intent and pause any automated sequence.
          await updateLeadOutcome(leadId, {
            intent_score: 100,
            intent_tier: "hot",
            sequence_paused: true,
          });
        }
        await logActivity(ctx.org.id, leadId, "handoff", {
          reason: typeof input.reason === "string" ? input.reason : null,
        });
        ctx.leadId = leadId ?? ctx.leadId ?? null;
        return JSON.stringify({
          handed_off: true,
          message: "Let the visitor know a human agent will reach out shortly. If you don't have their contact yet, ask for it and call capture_lead.",
        });
      }

      default:
        return `Unknown tool: ${name}`;
    }
  } catch (err) {
    return `Tool ${name} failed: ${(err as Error).message}. Apologize briefly and offer to have an agent follow up.`;
  }
}
