/**
 * PickBarChart — pure CSS bar chart showing pick distribution per golfer.
 *
 * Shows all picked golfers as individual bars sorted by pick count descending.
 * The horizontal scroll container handles wide charts for tournaments with many
 * unique picks.
 */

import { useMemo, useState } from "react";
import type { GolferPickGroup } from "../../api/endpoints";
import { FOCUS_INSET } from "../../styles";

export interface PickBarChartProps {
  groups: GolferPickGroup[];
  noPickMembers: string[];
  isCompleted: boolean;
  myGolferName: string | null; // golfer the current user picked, or null if no pick
  effectiveMultiplier?: number;
  totalMembers: number; // total approved members in the league (for % calculation)
}

type Bar = {
  label: string;
  fullName: string;
  count: number;
  points: number | null;
  earnings: number | null;
  names: string[];
};

export function PickBarChart({ groups, noPickMembers, isCompleted, myGolferName, effectiveMultiplier, totalMembers }: PickBarChartProps) {
  const [tooltip, setTooltip] = useState<{ header: string; pct: string; names: string } | null>(null);

  const bars = useMemo(() => {
    // Sort by pick count desc, then alphabetically by last name for ties.
    const lastName = (name: string) => name.split(" ").pop() ?? name;
    const sortedGroups = [...groups].sort(
      (a, b) => b.pick_count - a.pick_count || lastName(a.golfer_name).localeCompare(lastName(b.golfer_name))
    );

    const result: Bar[] = sortedGroups.map((g) => ({
      label: g.golfer_name.split(" ").pop() ?? g.golfer_name,
      fullName: g.golfer_name,
      count: g.pick_count,
      points: isCompleted ? (g.pickers[0]?.points_earned ?? null) : null,
      earnings: isCompleted ? (g.earnings_usd ?? 0) : null,
      names: g.pickers.map((p) => p.display_name),
    }));

    // Add "No pick" bar
    if (noPickMembers.length > 0) {
      result.push({
        label: "No pick",
        fullName: "No pick",
        count: noPickMembers.length,
        points: null,
        earnings: null,
        names: noPickMembers,
      });
    }

    return result;
  }, [groups, noPickMembers, isCompleted]);

  const maxCount = Math.max(...bars.map((b) => b.count), 1);

  // Color scheme consistent with the site's green palette:
  //   dark green  = current user's pick (matches header/button style — "this is yours")
  //   light green = all other golfers (soft, clearly secondary)
  //   muted red   = no pick submitted
  function barColor(b: Bar): string {
    if (b.label === "No pick") return "bg-red-300";
    if (myGolferName && b.fullName === myGolferName) return "bg-green-800";
    return "bg-green-300";
  }

  function labelColor(b: Bar): string {
    if (b.label === "No pick") return "text-red-700";
    if (myGolferName && b.fullName === myGolferName) return "text-green-800 font-semibold";
    return "text-gray-700";
  }

  function countColor(b: Bar): string {
    if (myGolferName && b.fullName === myGolferName) return "text-green-800 font-semibold";
    return "text-gray-700";
  }

  function buildTooltip(b: Bar): { header: string; pct: string; names: string } {
    let earningsStr = "";
    if (b.earnings != null) {
      const mult = effectiveMultiplier ?? 1;
      if (mult > 1) {
        const multiplied = Math.round(b.earnings * mult);
        earningsStr = ` — $${b.earnings.toLocaleString()} (${mult}× = $${multiplied.toLocaleString()})`;
      } else {
        earningsStr = ` — $${b.earnings.toLocaleString()}`;
      }
    }
    const header = b.label === "No pick" ? "No pick" : `${b.fullName}${earningsStr}`;
    const pct = totalMembers > 0
      ? `${((b.count / totalMembers) * 100).toFixed(1)}% of league`
      : "";
    const names = b.names.length
      ? [...b.names].sort((a, c) => a.localeCompare(c)).join(", ")
      : "";
    return { header, pct, names };
  }

  return (
    <div className="space-y-2">
      {/* Scrollable wrapper — on narrow screens the chart scrolls horizontally
          while the tooltip below stays full-width. contain-inline-size stops the chart's
          minimum width from stretching the page around it. */}
      <div className="overflow-x-auto contain-inline-size">
        {/* Right padding leaves room for the last slanted label */}
        <div className="px-1 pr-5" style={{ minWidth: `${bars.length * 32}px` }}>
          <div className="flex items-end gap-1 sm:gap-2 h-40">
            {bars.map((b) => (
              <button
                key={b.fullName}
                type="button"
                className={`flex-1 h-full flex flex-col justify-end items-center cursor-pointer group rounded-lg ${FOCUS_INSET}`}
                onClick={() => {
                  const tt = buildTooltip(b);
                  setTooltip((prev) => (prev?.header === tt.header ? null : tt));
                }}
              >
                {/* Count + percentage stacked above the bar */}
                <span className={`text-xs mb-0.5 text-center leading-tight tabular-nums ${countColor(b)}`}>
                  <span className="block">{b.count}</span>
                  {totalMembers > 0 && (
                    <span className="block">{((b.count / totalMembers) * 100).toFixed(b.count * 100 < totalMembers ? 1 : 0)}%</span>
                  )}
                </span>
                {/* Bar — percentage height resolves against the h-full column */}
                <span
                  className={`block w-full rounded-t transition-opacity group-hover:opacity-70 ${barColor(b)}`}
                  style={{ height: `${(b.count / maxCount) * 100}%`, minHeight: "4px" }}
                />
              </button>
            ))}
          </div>

          {/* X-axis labels — rotated 45deg downward so long names don't collide or overlap bars */}
          <div className="flex gap-1 sm:gap-2 h-16">
            {bars.map((b) => (
              <div key={b.fullName} className="flex-1 relative overflow-visible">
                <span className={`text-xs whitespace-nowrap absolute top-1 left-1/2 rotate-45 origin-top-left ${labelColor(b)}`}>
                  {b.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tooltip */}
      {tooltip && (
        <div className="text-sm bg-gray-100 rounded-lg px-4 py-3 space-y-0.5">
          <p className="font-semibold text-gray-900">{tooltip.header}</p>
          {tooltip.pct && <p className="text-gray-600">{tooltip.pct}</p>}
          {tooltip.names && <p className="text-gray-700">{tooltip.names}</p>}
        </div>
      )}
    </div>
  );
}
