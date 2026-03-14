import { config } from "./config";

/** Low-level ElevenLabs Conversational AI client. */

async function elevenRequest(method: string, path: string, body?: unknown) {
  const res = await fetch(`${config.elevenlabs.baseUrl}${path}`, {
    method,
    headers: { "xi-api-key": config.elevenlabs.apiKey, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(`ElevenLabs ${method} ${path} -> ${res.status}`) as Error & { status?: number; body?: unknown };
    err.status = res.status;
    err.body = json;
    throw err;
  }
  return json as Record<string, unknown>;
}

export async function outboundCall(opts: {
  agentId: string;
  agentPhoneNumberId: string;
  toNumber: string;
  dynamicVariables?: Record<string, string>;
}) {
  return elevenRequest("POST", "/v1/convai/twilio/outbound-call", {
    agent_id: opts.agentId,
    agent_phone_number_id: opts.agentPhoneNumberId,
    to_number: opts.toNumber,
    conversation_initiation_client_data: { dynamic_variables: opts.dynamicVariables || {} },
  });
}

interface ToolDef {
  type: string;
  name: string;
  description: string;
  api_schema: Record<string, unknown>;
}

export function buildServerTools(publicUrl: string): ToolDef[] {
  const base = publicUrl.replace(/\/+$/, "");
  return [
    {
      type: "webhook",
      name: "check_availability",
      description:
        "Get real open appointment slots from the calendar. Call this before offering any times. Optionally pass a date_preference in natural language.",
      api_schema: {
        url: `${base}/api/tools/check-availability`,
        method: "POST",
        request_body_schema: {
          type: "object",
          properties: {
            lead_id: { type: "string", description: "The lead id from the system prompt context." },
            date_preference: { type: "string", description: "Optional preferred day/time." },
          },
          required: ["lead_id"],
        },
      },
    },
    {
      type: "webhook",
      name: "book_appointment",
      description: "Book the appointment once the caller chose a specific time returned by check_availability.",
      api_schema: {
        url: `${base}/api/tools/book-appointment`,
        method: "POST",
        request_body_schema: {
          type: "object",
          properties: {
            lead_id: { type: "string", description: "The lead id from the conversation context." },
            slot_start: { type: "string", description: "Exact ISO start time chosen by the caller." },
            attendee_name: { type: "string", description: "The caller's full name." },
            attendee_email: { type: "string", description: "The caller's email address." },
            notes: { type: "string", description: "Any useful notes from the call." },
          },
          required: ["lead_id", "slot_start"],
        },
      },
    },
  ];
}

export async function createAgent(opts: {
  name: string;
  systemPrompt: string;
  firstMessage: string;
  voiceId: string;
  llmModel?: string;
  tools: ToolDef[];
}) {
  return elevenRequest("POST", "/v1/convai/agents/create", {
    name: opts.name,
    conversation_config: {
      agent: {
        first_message: opts.firstMessage,
        language: "en",
        // Omit llm to use ElevenLabs' fast default (Gemini 2.5 Flash) for low latency.
        prompt: { prompt: opts.systemPrompt, ...(opts.llmModel ? { llm: opts.llmModel } : {}), tools: opts.tools },
      },
      // Flash v2.5 = lowest-latency TTS (~75ms), best for live phone calls.
      tts: { voice_id: opts.voiceId, model_id: "eleven_flash_v2_5" },
    },
  });
}

export async function listPhoneNumbers() {
  return elevenRequest("GET", "/v1/convai/phone-numbers");
}

export async function importTwilioNumber(opts: { phoneNumber: string; label?: string; accountSid: string; authToken: string }) {
  return elevenRequest("POST", "/v1/convai/phone-numbers", {
    provider: "twilio",
    phone_number: opts.phoneNumber,
    label: opts.label || "Velo",
    sid: opts.accountSid,
    token: opts.authToken,
  });
}

export async function updateAgent(agentId: string, opts: { systemPrompt?: string; firstMessage?: string; voiceId?: string; llmModel?: string; tools?: ToolDef[] }) {
  return elevenRequest("PATCH", `/v1/convai/agents/${agentId}`, {
    conversation_config: {
      agent: {
        ...(opts.firstMessage ? { first_message: opts.firstMessage } : {}),
        prompt: {
          ...(opts.systemPrompt ? { prompt: opts.systemPrompt } : {}),
          ...(opts.llmModel ? { llm: opts.llmModel } : {}),
          ...(opts.tools ? { tools: opts.tools } : {}),
        },
      },
      ...(opts.voiceId ? { tts: { voice_id: opts.voiceId } } : {}),
    },
  });
}
