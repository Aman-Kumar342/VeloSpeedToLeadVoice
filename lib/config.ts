/**
 * Platform-level config (the operator's shared provider accounts).
 * Per-tenant settings (business name, timezone, agent ids, call window, dry-run)
 * live on the `organizations` row, not here.
 */
const str = (v: string | undefined, fallback = "") => (v ?? fallback).trim();
const bool = (v: string | undefined, fallback = false) =>
  v === undefined || v === "" ? fallback : ["1", "true", "yes", "on"].includes(v.toLowerCase());

export const config = {
  app: {
    publicUrl: str(process.env.PUBLIC_URL || process.env.NEXT_PUBLIC_APP_URL).replace(/\/+$/, ""),
    // Global kill-switch. Even if an org has dry_run=false, DRY_RUN=true here wins.
    dryRunGlobal: bool(process.env.DRY_RUN, false),
    // Shared secret guarding /api/cron/tick.
    cronSecret: str(process.env.CRON_SECRET),
    // CAN-SPAM physical mailing address injected into email footers.
    physicalAddress: str(process.env.PHYSICAL_ADDRESS),
  },
  anthropic: {
    apiKey: str(process.env.ANTHROPIC_API_KEY),
    // Fast/cheap default for the real-time chatbot widget; bump to opus for demos.
    model: str(process.env.CLAUDE_MODEL, "claude-haiku-4-5"),
    // Optional Anthropic-compatible gateway (e.g. EastRouter at
    // https://api.eastrouter.com/api/anthropic, serving z-ai/glm-4.6). Empty =
    // talk to Anthropic directly. The SDK's x-api-key auth works against both.
    baseUrl: str(process.env.ANTHROPIC_BASE_URL),
  },
  elevenlabs: {
    apiKey: str(process.env.ELEVENLABS_API_KEY),
    baseUrl: "https://api.elevenlabs.io",
    webhookSecret: str(process.env.ELEVENLABS_WEBHOOK_SECRET),
    // Platform-shared agent/number/voice so EVERY new business is call-ready
    // immediately (it introduces itself per-business via the {{business_name}}
    // dynamic variable). A business can still override these in Settings.
    defaultAgentId: str(process.env.ELEVENLABS_AGENT_ID),
    defaultPhoneNumberId: str(process.env.ELEVENLABS_PHONE_NUMBER_ID),
    defaultVoiceId: str(process.env.ELEVENLABS_VOICE_ID),
  },
  twilio: {
    accountSid: str(process.env.TWILIO_ACCOUNT_SID),
    authToken: str(process.env.TWILIO_AUTH_TOKEN),
    phoneNumber: str(process.env.TWILIO_PHONE_NUMBER),
    messagingServiceSid: str(process.env.TWILIO_MESSAGING_SERVICE_SID),
  },
  resend: {
    apiKey: str(process.env.RESEND_API_KEY),
    baseUrl: "https://api.resend.com",
    fromEmail: str(process.env.RESEND_FROM_EMAIL, "Velo <onboarding@resend.dev>"),
  },
  calcom: {
    apiKey: str(process.env.CAL_API_KEY),
    baseUrl: "https://api.cal.com/v2",
    apiVersionSlots: str(process.env.CAL_API_VERSION_SLOTS, "2024-09-04"),
    apiVersionBookings: str(process.env.CAL_API_VERSION_BOOKINGS, "2024-08-13"),
  },
};

export const features = {
  elevenlabs: Boolean(config.elevenlabs.apiKey),
  calcom: Boolean(config.calcom.apiKey),
  anthropic: Boolean(config.anthropic.apiKey),
  sms: Boolean(config.twilio.accountSid && config.twilio.authToken && config.twilio.phoneNumber),
  resend: Boolean(config.resend.apiKey),
};
