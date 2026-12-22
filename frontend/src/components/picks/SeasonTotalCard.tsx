/**
 * SeasonTotalCard — a member's season: total and place, one bar per finished tournament, then four figures.
 */

import { useEffect, useRef, useState } from "react";
import { FOCUS_INSET } from "../../styles";
import { StatCard } from "../StatCard";
import { formatDate, formatPoints } from "../../utils";

/** The white part under the green total. The border sits here so it doesn't outline the green. */
const LOWER = "rounded-b-xl border border-t-0 border-gray-200 bg-white";

export interface Week {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  /** Null when they didn't pick. */
  golfer: string | null;
  /** "T5th", "Missed cut" */
  finish?: string;
  /** "1.5× points" or "" */
  multiplier: string;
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

const dates = (w: Week) => `${formatDate(w.startDate)}–${formatDate(w.endDate)}`;
const result = (w: Week) => [formatPoints(w.points, false), w.finish].filter(Boolean).join(", ");
/** The multiplier doesn't change a no-pick penalty. */
const multiplier = (w: Week) => w.golfer !== null && w.multiplier;

/** One column per week. Hover, keyboard focus or a tap shows that week's pick under the chart. */
function WeekChart({ weeks, top }: { weeks: Week[]; top: number }) {
  const chart = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ index: number; center: number } | null>(null);
  const shown = open && weeks[open.index];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    // iPhones don't focus a tapped button, so blur can't tell us about a tap elsewhere
    const onPress = (e: PointerEvent) => { if (!chart.current?.contains(e.target as Node)) setOpen(null); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress);
    };
  }, [open]);

  const month = (w: Week) => formatDate(w.startDate).split(" ")[0];
  const starts = weeks.flatMap((w, i) => (i === 0 || month(w) !== month(weeks[i - 1]) ? [i] : []));
  const crowded = (i: number) => {
    const next = starts[starts.indexOf(i) + 1];
    return next !== undefined && ((next - i) * PHONE_CHART) / weeks.length < LABEL;
  };
  const show = (index: number, column: HTMLElement) =>
    setOpen({ index, center: column.offsetLeft + column.offsetWidth / 2 });

  return (
    <div ref={chart} className="relative">
      <div
        role="group"
        aria-label="Points by tournament"
        className="grid -mx-0.5 sm:-mx-1"
        style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 4rem))` }}
      >
        {weeks.map((w, i) => (
          <button
            key={w.id}
            type="button"
            aria-label={[w.golfer ?? "No pick", w.name, dates(w), result(w), multiplier(w)].filter(Boolean).join(", ")}
            onPointerEnter={(e) => { if (e.pointerType === "mouse") show(i, e.currentTarget); }}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") setOpen(null); }}
            onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) show(i, e.currentTarget); }}
            onBlur={() => setOpen(null)}
            onClick={(e) => {
              if ((e.nativeEvent as PointerEvent).pointerType === "mouse") return; // already open from hovering
              if (open?.index === i) setOpen(null);
              else show(i, e.currentTarget);
            }}
            className={`block min-w-0 rounded-sm text-left ${FOCUS_INSET}`}
          >
            <span className={`flex h-28 sm:h-36 items-end border-b border-gray-300 px-0.5 sm:px-1 ${open?.index === i ? "bg-gray-100" : ""}`}>
              {w.golfer !== null && (
                <span
                  className={`w-full rounded-t-sm ${w.points > 0 ? "bg-green-700" : "bg-gray-400"}`}
                  style={{ height: `${Math.max(6, (w.points / top) * 100)}%` }}
                />
              )}
            </span>
            {/* A fixed block below the line marks a miss. It isn't to scale. */}
            <span className="block h-3 px-0.5 sm:px-1">
              {w.golfer === null && <span className="block h-full rounded-b-sm bg-red-500" />}
            </span>
            <span className={`block mt-1 h-5 px-0.5 sm:px-1 whitespace-nowrap text-sm text-gray-600 ${crowded(i) ? "max-sm:invisible" : ""}`}>
              {starts.includes(i) && month(w)}
            </span>
          </button>
        ))}
      </div>

      {/* Under the chart, so it never covers a bar. The buttons already say all this to screen readers. */}
      {shown && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-full z-10 mt-1 w-(--w) [--w:16rem] sm:[--w:20rem] rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm text-gray-700 shadow-lg"
          style={{ left: `clamp(0px, ${open.center}px - var(--w) / 2, 100% - var(--w))` }}
        >
          <p className="font-display text-base font-bold leading-tight text-gray-900 break-words">{shown.golfer ?? "No pick"}</p>
          <p>{shown.name}</p>
          <p className="flex flex-wrap gap-x-3">
            {dates(shown)}
            {multiplier(shown) && <span className="font-semibold text-gray-900">{shown.multiplier}</span>}
          </p>
          <p className="mt-1 tabular-nums">
            <span className={`font-bold ${shown.points > 0 ? "text-green-800" : shown.points < 0 ? "text-red-700" : "text-gray-900"}`}>
              {formatPoints(shown.points, false)}
            </span>
            {shown.finish && `, ${shown.finish}`}
          </p>
        </div>
      )}
    </div>
  );
}

export function SeasonTotalCard({ weeks, place, hasPlayoffs }: SeasonTotalCardProps) {
  const total = Math.round(weeks.reduce((sum, w) => sum + w.points, 0));
  const picked = weeks.filter((w) => w.golfer !== null);
  const cuts = picked.filter((w) => w.missedCut).length;
  const best = picked.length > 0 ? Math.max(...picked.map((w) => w.points)) : null;
  const top = best && best > 0 ? best : 1;

  // Picks that earned nothing without missing the cut: withdrew, or never played
  const zeroLabel = picked.some((w) => w.points <= 0 && !w.missedCut) ? "No points" : "Missed cut";
  const key = [
    { color: "bg-green-700", label: "Points won", show: picked.some((w) => w.points > 0) },
    { color: "bg-gray-400", label: zeroLabel, show: picked.some((w) => w.points <= 0) },
    { color: "bg-red-500", label: "No pick", show: picked.length < weeks.length },
  ].filter((k) => k.show);

  return (
    <div className="overflow-hidden rounded-xl">
      <div className="bg-green-800 text-white p-5 sm:p-8">
        <h2 className="font-semibold text-green-100">{hasPlayoffs ? "Regular season total" : "Season total"}</h2>
        <p className="mt-1 font-display text-[40px] sm:text-6xl font-bold leading-none tabular-nums">{formatPoints(total, false)}</p>
        {place && <p className="mt-4 text-lg tabular-nums">{place}</p>}
      </div>

      {weeks.length === 0 ? (
        <p className={`${LOWER} px-5 sm:px-8 py-5 text-gray-700`}>Each week will show here after the first tournament.</p>
      ) : (
        <div className={`${LOWER} p-5 sm:p-8`}>
          <WeekChart weeks={weeks} top={top} />

          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-600">
            {key.map((k) => (
              <li key={k.label} className="flex items-center gap-2">
                <span className={`size-3 rounded-sm ${k.color}`} aria-hidden="true" />
                {k.label}
              </li>
            ))}
          </ul>

          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-gray-200 pt-5">
            <StatCard label="Picks made" value={`${picked.length} of ${weeks.length}`} />
            <StatCard label={cuts === 1 ? "Missed cut" : "Missed cuts"} value={`${cuts}`} />
            <StatCard label="Average week" value={formatPoints(Math.round(total / weeks.length))} />
            <StatCard label="Best pick" value={formatPoints(best)} />
          </div>
        </div>
      )}
    </div>
  );
}
