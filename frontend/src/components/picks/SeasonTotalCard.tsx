import type { ReactNode } from "react";

export interface SeasonTotalCardProps {
  totalEarned: number;
  hasPlayoffs?: boolean;
  /** `<PicksStatCards />`, shown as one row inside the board. */
  children?: ReactNode;
}

export function SeasonTotalCard({ totalEarned, hasPlayoffs, children }: SeasonTotalCardProps) {
  return (
    <div className="bg-green-900 rounded-xl text-white overflow-hidden">
      <div className="p-5 sm:p-6">
        <p className="text-sm text-green-100">{hasPlayoffs ? "Regular season total" : "Season total"}</p>
        <p className="mt-1 text-3xl sm:text-4xl font-semibold tabular-nums">
          {totalEarned < 0 ? "-" : ""}${Math.round(Math.abs(totalEarned)).toLocaleString()}
        </p>
      </div>
      {children && <div className="border-t border-white/25">{children}</div>}
    </div>
  );
}
