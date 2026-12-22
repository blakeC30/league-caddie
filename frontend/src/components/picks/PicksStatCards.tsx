import { StatCard } from "../StatCard";
import { formatPoints } from "../../utils";

export interface PicksStatCardsProps {
  finalTournamentCount: number;
  submittedForFinalCount: number;
  scoredPicksCount: number;
  cutsMissedCount: number;
  bestPickPoints: number | null;
  bestPickGolferName?: string;
  avgEarnings: number | null;
}

/** The season's four figures. Goes inside SeasonTotalCard. */
export function PicksStatCards({
  finalTournamentCount,
  submittedForFinalCount,
  scoredPicksCount,
  cutsMissedCount,
  bestPickPoints,
  bestPickGolferName,
  avgEarnings,
}: PicksStatCardsProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-5 bg-green-900 rounded-xl p-5 sm:p-6">
      <StatCard onGreen label="Picks made" value={`${submittedForFinalCount} of ${finalTournamentCount}`} />
      <StatCard onGreen label="Missed cuts" value={`${cutsMissedCount} of ${scoredPicksCount}`} />
      <StatCard onGreen label="Best pick" value={formatPoints(bestPickPoints)} sub={bestPickGolferName} />
      <StatCard
        onGreen
        label="Average"
        value={formatPoints(avgEarnings !== null ? Math.round(avgEarnings) : null)}
        sub="per tournament"
      />
    </div>
  );
}
