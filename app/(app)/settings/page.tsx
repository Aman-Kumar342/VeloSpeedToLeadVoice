import { redirect } from "next/navigation";
import { getActiveOrg } from "@/lib/orgs";
import { VERTICALS } from "@/lib/verticals";
import { getEventTypes } from "@/lib/calcom";
import { config } from "@/lib/config";
import { PageHeader } from "@/components/ui/primitives";
import { SettingsForm, type VoiceOption } from "./SettingsForm";

const TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Toronto",
  "Australia/Sydney",
];

const VOICES: VoiceOption[] = [
  { id: "cjVigY5qzO86Huf0OWal", name: "Eric", desc: "Smooth, trustworthy", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/cjVigY5qzO86Huf0OWal/d098fda0-6456-4030-b3d8-63aa048c9070.mp3" },
  { id: "cgSgspJ2msm6clMCkdW9", name: "Jessica", desc: "Warm, bright", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/cgSgspJ2msm6clMCkdW9/56a97bf8-b69b-448f-846c-c3a11683d45a.mp3" },
  { id: "iP95p4xoKVk53GoZ742B", name: "Chris", desc: "Down-to-earth", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/iP95p4xoKVk53GoZ742B/3f4bde72-cc48-40dd-829f-57fbf906f4d7.mp3" },
  { id: "bIHbv24MWmeRgasZH58o", name: "Will", desc: "Relaxed", preview: "https://storage.googleapis.com/eleven-public-prod/premade/voices/bIHbv24MWmeRgasZH58o/8caf8f3d-ad29-4980-af41-53f20c72d7a4.mp3" },
];

export default async function SettingsPage() {
  const org = await getActiveOrg();
  if (!org) redirect("/onboarding");

  const base = config.app.publicUrl || "http://localhost:3009";
  const events = await getEventTypes();

  const calConnected =
    Boolean(config.calcom.apiKey) && (events.length > 0 || Boolean(org.default_cal_event_type_id));
  const agentConnected = Boolean(org.default_agent_id && org.elevenlabs_phone_number_id);
  const voiceSet = Boolean(org.elevenlabs_voice_id);

  const selectedVoiceName =
    VOICES.find((v) => v.id === org.elevenlabs_voice_id)?.name ?? (voiceSet ? "Custom" : "—");
  const selectedEvent = events.find((e) => e.id === org.default_cal_event_type_id);

  return (
    <div className="page">
      <PageHeader
        title="Settings"
        desc="Pick the meeting to book and the voice that calls. Velo handles the rest."
      />
      <SettingsForm
        org={{
          id: org.id,
          slug: org.slug,
          business_name: org.business_name,
          name: org.name,
          timezone: org.timezone,
          default_vertical: org.default_vertical,
          dry_run: org.dry_run,
          enforce_call_window: org.enforce_call_window,
          call_window_start: org.call_window_start,
          call_window_end: org.call_window_end,
          elevenlabs_voice_id: org.elevenlabs_voice_id,
          elevenlabs_phone_number_id: org.elevenlabs_phone_number_id,
          default_agent_id: org.default_agent_id,
          default_cal_event_type_id: org.default_cal_event_type_id,
          sms_enabled: org.sms_enabled,
          email_enabled: org.email_enabled,
          from_email: org.from_email,
          widget_agent_name: org.widget_agent_name,
          widget_avatar_url: org.widget_avatar_url,
          widget_greeting: org.widget_greeting,
        }}
        voices={VOICES}
        events={events.map((e) => ({ id: e.id, title: e.title, length: e.length }))}
        timezones={TIMEZONES}
        verticals={VERTICALS.map((v) => ({ key: v.key, displayName: v.displayName }))}
        base={base}
        hasCalKey={Boolean(config.calcom.apiKey)}
        calConnected={calConnected}
        agentConnected={agentConnected}
        voiceSet={voiceSet}
        selectedVoiceName={selectedVoiceName}
        selectedEventTitle={selectedEvent ? selectedEvent.title : null}
      />
    </div>
  );
}
