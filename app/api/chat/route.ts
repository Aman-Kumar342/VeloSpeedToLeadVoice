import Anthropic from "@anthropic-ai/sdk";
import { config } from "@/lib/config";
import { getOrgBySlug } from "@/lib/db";
import {
  buildSystemPrompt,
  CHAT_TOOLS,
  ensureConversation,
  loadHistory,
  persistTurn,
  searchListings,
  executeTool,
  type ToolContext,
} from "@/lib/chat";

export const dynamic = "force-dynamic";

// ---------------------------------------------------------------------------
// CORS — the widget is embedded on arbitrary customer sites.
// ---------------------------------------------------------------------------

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...CORS_HEADERS },
  });
}

// ---------------------------------------------------------------------------
// Defensive limits.
// ---------------------------------------------------------------------------

const MAX_MESSAGE_CHARS = 2000;
const MAX_HISTORY_TURNS = 24; // keep the last N user/assistant turns
const MAX_TOOL_ITERATIONS = 5;

// ---------------------------------------------------------------------------
// POST
// ---------------------------------------------------------------------------

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  const slug = String(body.slug || "").trim();
  const visitorId = body.visitor_id ? String(body.visitor_id) : null;
  const pageUrl = body.page_url ? String(body.page_url) : null;
  const conversationIdIn = body.conversation_id ? String(body.conversation_id) : null;
  const listingContext = body.listing_context ? String(body.listing_context) : null;
  let message = String(body.message || "").trim();

  if (!slug) return jsonResponse({ error: "missing_slug" }, 400);
  if (!message) return jsonResponse({ error: "empty_message" }, 400);
  if (message.length > MAX_MESSAGE_CHARS) message = message.slice(0, MAX_MESSAGE_CHARS);

  const org = await getOrgBySlug(slug);
  if (!org) return jsonResponse({ error: "unknown_business" }, 404);

  // Graceful degradation when no Anthropic key is configured: the widget still
  // works as a contact-capture form instead of breaking.
  if (!config.anthropic.apiKey) {
    return jsonResponse({
      reply:
        "Our assistant is being set up — leave your name and number and an agent will reach out.",
      needs_key: true,
    });
  }

  // Set up the conversation + persist the inbound user turn.
  const conversationId = await ensureConversation({ orgId: org.id, visitorId, pageUrl, conversationId: conversationIdIn });
  await persistTurn(conversationId, "user", message);

  // Build the Anthropic message list from stored history.
  const history = await loadHistory(conversationId);
  const trimmed = history.slice(-MAX_HISTORY_TURNS);
  const messages: Anthropic.MessageParam[] = trimmed.map((t) => ({ role: t.role, content: t.content }));

  // Prefetch listings so the model has inventory context up front.
  const listingsCount = (await searchListings(org.id, {})).length;
  const system = buildSystemPrompt(org, listingsCount);

  // If the visitor is looking at a specific listing, hint the model.
  if (listingContext && messages.length > 0) {
    const last = messages[messages.length - 1];
    if (last.role === "user" && typeof last.content === "string") {
      last.content = `[Visitor is viewing: ${listingContext.slice(0, 200)}]\n${last.content}`;
    }
  }

  const anthropic = new Anthropic({
    apiKey: config.anthropic.apiKey,
    // Route through an Anthropic-compatible gateway (EastRouter / GLM) when set.
    ...(config.anthropic.baseUrl ? { baseURL: config.anthropic.baseUrl } : {}),
  });
  const ctx: ToolContext = { org, conversationId, visitorId, pageUrl };

  let finalText = "";
  try {
    for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
      const response = await anthropic.messages.create({
        model: config.anthropic.model,
        max_tokens: 1024,
        system,
        tools: CHAT_TOOLS,
        messages,
      });

      // Append the assistant turn (preserves tool_use blocks for the loop).
      messages.push({ role: "assistant", content: response.content });

      if (response.stop_reason !== "tool_use") {
        finalText = textFromContent(response.content);
        break;
      }

      // Execute every requested tool, collect results into ONE user message.
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type === "tool_use") {
          const result = await executeTool(block.name, (block.input as Record<string, unknown>) ?? {}, ctx);
          toolResults.push({ type: "tool_result", tool_use_id: block.id, content: result });
        }
      }

      if (toolResults.length === 0) {
        finalText = textFromContent(response.content);
        break;
      }

      messages.push({ role: "user", content: toolResults });

      // If we exhausted the loop, fall back to whatever text we have.
      if (i === MAX_TOOL_ITERATIONS - 1) {
        finalText = textFromContent(response.content);
      }
    }
  } catch (err) {
    finalText =
      "Sorry — I hit a snag just now. If you leave your name and number, an agent will follow up right away.";
    // Persist a system note for debugging; not shown to the user.
    await persistTurn(conversationId, "system", `error: ${(err as Error).message}`);
  }

  if (!finalText) {
    finalText = "Thanks for reaching out — how can I help you with your home search today?";
  }

  await persistTurn(conversationId, "assistant", finalText);

  // -----------------------------------------------------------------------
  // Response shape: JSON or SSE stream.
  // -----------------------------------------------------------------------
  const url = new URL(req.url);
  const wantsStream =
    url.searchParams.get("stream") !== "0" && (req.headers.get("accept") || "").includes("text/event-stream");

  const meta = { conversation_id: conversationId, booked: Boolean(ctx.booked), lead_id: ctx.leadId ?? null };

  if (!wantsStream) {
    return jsonResponse({ reply: finalText, ...meta });
  }

  // Simple emit: chunk the already-computed answer over SSE.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const chunks = chunkText(finalText);
      for (const text of chunks) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "token", text })}\n\n`));
      }
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "done", ...meta })}\n\n`));
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      ...CORS_HEADERS,
    },
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function textFromContent(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

/** Break the final answer into word-ish chunks for a typewriter effect. */
function chunkText(text: string): string[] {
  const parts = text.match(/\S+\s*/g);
  return parts ?? [text];
}
