import { Flame, Thermometer, Snowflake, CalendarCheck, MapPin, Reply } from "lucide-react";
import { StatCard } from "@/components/ui/primitives";
import { StatCardEnhanced } from "@/components/ui/StatCardEnhanced";
import { deriveSeries } from "@/lib/metrics";

/**
 * Intent overview hero: Hot/Warm/Cold StatCardEnhanced cards (with momentum
 * deltas + sparklines), a stacked temperature bar (red / amber / muted), and a
 * conversion strip (booked, site visits, replies today). All counts are
 * pre-aggregated by getIntentFunnel(); the momentum is presentational.
 */
export function IntentFunnel({
  hot,
  warm,
  cold,
  booked,
  siteVisits,
  repliesToday,
}: {
  hot: number;
  warm: number;
  cold: number;
  booked: number;
  siteVisits: number;
  repliesToday: number;
}) {
  const total = hot + warm + cold;
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : 0);

  const hotS = deriveSeries(hot);
  const warmS = deriveSeries(warm);
  const coldS = deriveSeries(cold);

  return (
    <div className="stack gap-12">
      <div className="grid grid-3">
        <StatCardEnhanced
          accent
          label="Hot"
          value={String(hot)}
          meta="Ready to book"
          icon={<Flame size={15} />}
          delta={hotS.delta}
          sparkline={hotS.points}
          sparklineColor="var(--red)"
        />
        <StatCardEnhanced
          label="Warm"
          value={String(warm)}
          meta="Nurturing"
          icon={<Thermometer size={15} />}
          delta={warmS.delta}
          sparkline={warmS.points}
          sparklineColor="var(--amber)"
        />
        <StatCardEnhanced
          label="Cold"
          value={String(cold)}
          meta="Re-activation"
          icon={<Snowflake size={15} />}
          delta={coldS.delta}
          sparkline={coldS.points}
          sparklineColor="var(--gray-dot)"
        />
      </div>

      <div className="card card-pad stack gap-8">
        <div className="row-between">
          <span className="card-title">Pipeline temperature</span>
          <span className="card-sub mono tnum">{total} leads</span>
        </div>
        <div className="progress intent-meter" role="img" aria-label="Hot, warm and cold lead split">
          <div className="intent-meter-fill" style={{ width: `${pct(hot)}%`, background: "var(--red)" }} />
          <div className="intent-meter-fill" style={{ width: `${pct(warm)}%`, background: "var(--amber)" }} />
          <div className="intent-meter-fill" style={{ width: `${pct(cold)}%`, background: "var(--gray-dot)" }} />
        </div>
        <div className="row gap-12">
          <span className="row gap-6 card-sub"><span className="dot" style={{ background: "var(--red)" }} /> Hot</span>
          <span className="row gap-6 card-sub"><span className="dot" style={{ background: "var(--amber)" }} /> Warm</span>
          <span className="row gap-6 card-sub"><span className="dot" style={{ background: "var(--gray-dot)" }} /> Cold</span>
        </div>
      </div>

      <div className="grid grid-3">
        <StatCard label="Booked" value={String(booked)} icon={<CalendarCheck size={15} />} />
        <StatCard label="Site visits" value={String(siteVisits)} icon={<MapPin size={15} />} />
        <StatCard label="Replies today" value={String(repliesToday)} icon={<Reply size={15} />} />
      </div>
    </div>
  );
}
