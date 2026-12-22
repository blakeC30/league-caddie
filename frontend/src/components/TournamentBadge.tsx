/**
 * TournamentBadge — a tournament's status, multiplier, dates and purse as plain text.
 */

import type { Tournament } from "../api/endpoints";
import { formatDate as fmt, formatPurse } from "../utils";

const STATUS_LABEL: Record<Tournament["status"], string> = {
  scheduled: "Upcoming",
  in_progress: "Live",
  completed: "Final",
};

interface Props {
  // Accept both plain Tournament and LeagueTournamentOut (which adds effective_multiplier).
  tournament: Tournament & { effective_multiplier?: number };
  showDates?: boolean;
  isPlayoff?: boolean;
  /** When true, renders badges and dates as separate exported sub-components. */
  compact?: boolean;
}

/** Status, multiplier and playoff. */
export function TournamentBadgePills({ tournament, isPlayoff = false }: { tournament: Tournament & { effective_multiplier?: number }; isPlayoff?: boolean }) {
  const mult = tournament.effective_multiplier;
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-xs sm:text-sm text-gray-600">
      {tournament.status === "in_progress" ? (
        <span className="inline-flex items-center gap-1.5 font-semibold text-green-800">
          <span className="w-2 h-2 rounded-full bg-green-600" aria-hidden="true" />
          {STATUS_LABEL.in_progress}
        </span>
      ) : (
        <span>{STATUS_LABEL[tournament.status]}</span>
      )}
      {mult !== undefined && mult > 1 && (
        <span className={mult >= 2 ? "font-semibold text-amber-800" : ""}>{mult}× points</span>
      )}
      {isPlayoff && <span>Playoff</span>}
    </div>
  );
}

/** Dates and purse. */
export function TournamentBadgeDates({ tournament }: { tournament: Tournament }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-xs sm:text-sm text-gray-600 tabular-nums">
      <span>{fmt(tournament.start_date)}–{fmt(tournament.end_date)}</span>
      {formatPurse(tournament.purse_usd) && <span>{formatPurse(tournament.purse_usd)} purse</span>}
    </div>
  );
}

export function TournamentBadge({ tournament, showDates = false, isPlayoff = false }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-xs sm:text-sm text-gray-600">
      <TournamentBadgePills tournament={tournament} isPlayoff={isPlayoff} />
      {showDates ? (
        <TournamentBadgeDates tournament={tournament} />
      ) : (
        formatPurse(tournament.purse_usd) && <span>{formatPurse(tournament.purse_usd)} purse</span>
      )}
    </div>
  );
}
