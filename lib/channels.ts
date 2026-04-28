import { MessageSquare, Mail, Phone, MessageCircle, type LucideIcon } from "lucide-react";
import type { Channel, IntentTier, PillVariant } from "./types";

/**
 * One source of truth for channel + intent visual language, reused across the
 * timeline, sequence rail, badges, and inbox. Uses ONLY existing design tokens
 * (--blue, --amber, --accent, --red, --muted) so the calm light palette holds.
 */

export interface ChannelMeta {
  icon: LucideIcon;
  colorVar: string;
  label: string;
}

export const CHANNELS: Record<Channel, ChannelMeta> = {
  text: { icon: MessageSquare, colorVar: "var(--blue)", label: "Text" },
  email: { icon: Mail, colorVar: "var(--amber)", label: "Email" },
  voice: { icon: Phone, colorVar: "var(--accent)", label: "Voice" },
};

export function channelMeta(c: Channel | string | null | undefined): ChannelMeta {
  return CHANNELS[(c as Channel)] ?? { icon: MessageCircle, colorVar: "var(--muted)", label: String(c ?? "—") };
}

export interface TierMeta {
  pillVariant: PillVariant;
  label: string;
  colorVar: string;
}

export function intentTierMeta(tier: IntentTier): TierMeta {
  switch (tier) {
    case "hot":
      return { pillVariant: "red", label: "Hot", colorVar: "var(--red)" };
    case "warm":
      return { pillVariant: "amber", label: "Warm", colorVar: "var(--amber)" };
    default:
      return { pillVariant: "muted", label: "Cold", colorVar: "var(--muted)" };
  }
}
