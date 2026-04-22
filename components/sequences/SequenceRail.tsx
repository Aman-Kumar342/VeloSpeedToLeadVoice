import { channelMeta } from "@/lib/channels";
import type { Channel } from "@/lib/types";

export interface SequenceRailStep {
  channel: Channel;
  label: string;
  offsetMinutes: number;
}

export interface SequenceStepMetrics {
  sent: number;
  delivered: number;
  replied: number;
}

/**
 * Horizontal connected sequence rail. Completed steps fill --accent, the current
 * step is highlighted, and a cap chip flags paused / opted-out states. The
 * optional metrics variant renders sent/delivered/replied counts under nodes.
 */
export function SequenceRail({
  steps,
  currentStep,
  paused,
  optedOut,
  metrics,
}: {
  steps: SequenceRailStep[];
  currentStep: number;
  paused?: boolean;
  optedOut?: boolean;
  metrics?: SequenceStepMetrics[];
}) {
  return (
    <div className="seq-rail">
      {steps.map((step, i) => {
        const meta = channelMeta(step.channel);
        const Icon = meta.icon;
        const day = Math.max(0, Math.round(step.offsetMinutes / 1440));
        const completed = i < currentStep;
        const current = i === currentStep && !optedOut;
        const m = metrics?.[i];
        return (
          <div key={i} className="seq-step">
            {i > 0 && <span className={`seq-connector${completed || current ? " done" : ""}`} />}
            <div
              className={`seq-node${completed ? " completed" : ""}${current ? " current" : ""}`}
              title={step.label}
            >
              <span className="seq-node-ico" style={current ? { color: meta.colorVar } : undefined}>
                <Icon size={14} />
              </span>
              <span className="seq-node-day mono tnum">{`Day ${day}`}</span>
              <span className="seq-node-label">{step.label}</span>
              {m && (
                <span className="seq-node-metrics mono tnum">
                  {m.sent} · {m.delivered} · {m.replied}
                </span>
              )}
            </div>
          </div>
        );
      })}
      {optedOut ? (
        <span className="pill pill-red seq-cap">Opted out</span>
      ) : paused ? (
        <span className="pill pill-muted seq-cap">Paused</span>
      ) : null}
    </div>
  );
}
