import type { ReactNode } from "react";
import type { LeagueTournamentOut } from "../api/endpoints";
import { fmtTournamentName, formatDate, formatPurse, tournamentNote } from "../utils";

/** The green half of a `<Board />`: tournament name, dates, purse, then "Live, 1.5× points". */
export function TournamentFacts({ tournament, as: Name = "h2", extra, children }: {
  tournament: LeagueTournamentOut;
  /** The tournament page and pick form choose the heading level that fits their title. */
  as?: "h1" | "h2" | "p";
  /** "Final" or "Playoff round 2", after the status. */
  extra?: string | false;
  children?: ReactNode;
}) {
  const purse = formatPurse(tournament.purse_usd);
  const note = [tournamentNote(tournament.status, tournament.effective_multiplier), extra].filter(Boolean).join(", ");
  return (
    <>
      <Name className="font-display text-2xl sm:text-3xl font-bold leading-tight">{fmtTournamentName(tournament.name)}</Name>
      <p className="mt-2 text-green-100 tabular-nums">
        {formatDate(tournament.start_date)}–{formatDate(tournament.end_date)}
        {purse && `, ${purse} purse`}
      </p>
      {note && <p className="mt-1 font-semibold">{note}</p>}
      {children}
    </>
  );
}
