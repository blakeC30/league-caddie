/**
 * SeasonTotalCard — a member's season: total and place, one bar per finished tournament, then four figures.
 */

import { StatCard } from "../StatCard";
import { formatDate, formatPoints } from "../../utils";

export interface Week {
  id: string;
  name: string;
  startDate: string;
  picked: boolean;
  /** Prize money after the multiplier, or the no-pick penalty (negative). */
  points: number;
  missedCut: boolean;
}

export interface SeasonTotalCardProps {
  /** Finished and paid regular-season tournaments, oldest first. */
  weeks: Week[];
  /** "36th of 192, $36,251 behind 35th" */
  place: string | null;
  hasPlayoffs: boolean;
}

/** Room a month name needs on a phone, and the narrowest chart there, in pixels. */
const LABEL = 28;
const PHONE_CHART = 288;

export function SeasonTotalCard({ weeks, place, hasPlayoffs }: SeasonTotalCardProps) {
  const total = Math.round(weeks.reduce((sum, w) => sum + w.points, 0));
  const picked = weeks.filter((w) => w.picked);
  const cuts = picked.filter((w) => w.missedCut).length;
  const best = picked.length > 0 ? Math.max(...picked.map((w) => w.points)) : null;
  const top = best && best > 0 ? best : 1;

  const month = (w: Week) => formatDate(w.startDate).split(" ")[0];
  const starts = weeks.flatMap((w, i) => (i === 0 || month(w) !== month(weeks[i - 1]) ? [i] : []));
  const crowded = (i: number) => {
    const next = starts[starts.indexOf(i) + 1];
    return next !== undefined && ((next - i) * PHONE_CHART) / weeks.length < LABEL;
  };

  // Picks that earned nothing without missing the cut: withdrew, or never played
  const zeroLabel = picked.some((w) => w.points <= 0 && !w.missedCut) ? "No points" : "Missed cut";
  const key = [
    { color: "bg-white", label: "Points won", show: picked.some((w) => w.points > 0) },
    { color: "bg-green-600", label: zeroLabel, show: picked.some((w) => w.points <= 0) },
    { color: "bg-red-400", label: "No pick", show: picked.length < weeks.length },
  ].filter((k) => k.show);

  return (
    <div className="overflow-hidden rounded-xl bg-green-800 text-white">
      <div className="p-5 sm:p-8">
        <h2 className="font-semibold text-green-100">{hasPlayoffs ? "Regular season total" : "Season total"}</h2>
        <p className="mt-1 text-[40px] sm:text-6xl font-bold leading-none tabular-nums">{formatPoints(total, false)}</p>
        {place && <p className="mt-4 text-lg tabular-nums">{place}</p>}
      </div>

      {weeks.length === 0 ? (
        <p className="bg-green-900 px-5 sm:px-8 py-5">Each week will show here after the first tournament.</p>
      ) : (
        <div className="bg-green-900 p-5 sm:p-8">
          <div
            role="img"
            aria-label={`${picked.length} pick${picked.length === 1 ? "" : "s"} made, ${weeks.length - picked.length} week${weeks.length - picked.length === 1 ? "" : "s"} missed${best !== null ? `, best week ${formatPoints(best, false)}` : ""}.`}
            className="grid gap-x-1 sm:gap-x-2"
            style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 4rem))` }}
          >
            {weeks.map((w, i) => (
              <div key={w.id} title={`${w.name}: ${w.picked ? "" : "no pick, "}${formatPoints(w.points, false)}`}>
                <div className="flex h-28 sm:h-36 items-end border-b border-green-600">
                  {w.picked && (
                    <div
                      className={`w-full rounded-t-sm ${w.points > 0 ? "bg-white" : "bg-green-600"}`}
                      style={{ height: `${Math.max(3, (w.points / top) * 100)}%` }}
                    />
                  )}
                </div>
                {/* A fixed block below the line marks a miss. It isn't to scale. */}
                <div className={`h-3 rounded-b-sm ${w.picked ? "" : "bg-red-400"}`} />
                <p className={`mt-1 h-5 whitespace-nowrap text-sm text-green-100 ${crowded(i) ? "max-sm:invisible" : ""}`}>
                  {starts.includes(i) && month(w)}
                </p>
              </div>
            ))}
          </div>

          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-green-100">
            {key.map((k) => (
              <li key={k.label} className="flex items-center gap-2">
                <span className={`size-3 rounded-sm ${k.color}`} aria-hidden="true" />
                {k.label}
              </li>
            ))}
          </ul>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-green-700 pt-5">
            <StatCard onGreen label="Picks made" value={`${picked.length} of ${weeks.length}`} />
            <StatCard onGreen label={cuts === 1 ? "Missed cut" : "Missed cuts"} value={`${cuts}`} />
            <StatCard onGreen label="Average week" value={formatPoints(Math.round(total / weeks.length))} />
            <StatCard onGreen label="Best pick" value={formatPoints(best)} />
          </div>
        </div>
      )}
    </div>
  );
}
