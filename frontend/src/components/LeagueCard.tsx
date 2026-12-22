/**
 * LeagueCard — at-a-glance card for a single league. This week's pick is the main thing on it.
 *
 * Pure presentational component — all data comes from the LeagueSummary prop
 * provided by the parent (Leagues page). No hooks or data fetching.
 */

import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { LeagueSummary } from "../api/endpoints";
import { BUTTON, BUTTON_SECONDARY, FOCUS } from "../styles";
import { fmtTournamentName, formatDate, formatPoints, formatPurse, formatRank, rankClass } from "../utils";

function PickLine({ color = "text-gray-900", children }: { color?: string; children: ReactNode }) {
  return <p className={`text-xl font-semibold leading-tight ${color}`}>{children}</p>;
}

export function LeagueCard({ summary }: { summary: LeagueSummary }) {
  const navigate = useNavigate();
  const current = summary.current_tournament;
  const canStillPick =
    !!current && (current.status === "scheduled" || (current.status === "in_progress" && !current.all_r1_teed_off));
  const pickOpen =
    summary.pick_window_open && !summary.playoff_scoring_pending && !(summary.is_playoff_week && !summary.is_in_playoffs);

  function goToPick(e: React.MouseEvent) {
    e.preventDefault(); // the whole card is a link to the league
    navigate(`/leagues/${summary.league_id}/pick`);
  }

  return (
    <Link
      to={`/leagues/${summary.league_id}`}
      className={`flex flex-col bg-white rounded-xl border border-gray-200 hover:border-gray-500 transition-colors ${FOCUS}`}
    >
      <div className="flex-1 p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="min-w-0 break-words text-lg font-semibold leading-tight text-gray-900">{summary.league_name}</h2>
          {summary.is_manager && <span className="shrink-0 text-sm text-gray-600">Manager</span>}
        </div>

        {current ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div className="flex-1 min-w-48 space-y-1">
              {summary.is_playoff_week && summary.my_playoff_picks.length > 0 ? (
                summary.my_playoff_picks.map((p, i) => (
                  <PickLine key={i} color="text-green-800">
                    {p.partner_name ? `${p.golfer_name} / ${p.partner_name}` : p.golfer_name}
                  </PickLine>
                ))
              ) : summary.is_playoff_week && !summary.is_in_playoffs ? (
                <PickLine>Not in this playoff round</PickLine>
              ) : summary.playoff_scoring_pending ? (
                <p className="text-sm font-medium text-amber-800">
                  Waiting for official prize money
                  {summary.scoring_pending_tournament_name && ` from ${fmtTournamentName(summary.scoring_pending_tournament_name)}`}
                </p>
              ) : summary.my_pick ? (
                <PickLine color="text-green-800">
                  {summary.my_pick.golfer_name}
                  {summary.my_pick.is_locked && <span className="ml-2 text-sm font-normal text-gray-600">Locked</span>}
                </PickLine>
              ) : !summary.pick_window_open && current.status === "scheduled" ? (
                summary.preceding_tournament_name && (
                  <p className="text-sm font-medium text-gray-900">
                    Picks open after {fmtTournamentName(summary.preceding_tournament_name)}
                  </p>
                )
              ) : canStillPick ? (
                <PickLine color="text-amber-800">No pick yet</PickLine>
              ) : (
                <PickLine color="text-red-700">No pick</PickLine>
              )}

              <p className="text-sm text-gray-900">{fmtTournamentName(current.name)}</p>
              <p className="flex flex-wrap gap-x-3 text-sm text-gray-600 tabular-nums">
                {current.status === "in_progress" && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-green-800">
                    <span className="w-2 h-2 rounded-full bg-green-600" aria-hidden="true" />
                    Live
                  </span>
                )}
                <span>{formatDate(current.start_date)}–{formatDate(current.end_date)}</span>
                {formatPurse(current.purse_usd) && <span>{formatPurse(current.purse_usd)} purse</span>}
                {current.effective_multiplier > 1 && (
                  <span className={current.effective_multiplier >= 2 ? "font-semibold text-amber-800" : ""}>
                    {current.effective_multiplier}× points
                  </span>
                )}
                {summary.is_playoff_week && <span>Playoff</span>}
              </p>
            </div>
            {pickOpen && !summary.my_pick && canStillPick && (
              <button type="button" onClick={goToPick} className={`${BUTTON} shrink-0`}>
                Make pick
              </button>
            )}
            {pickOpen && summary.my_pick && !summary.my_pick.is_locked && (
              <button type="button" onClick={goToPick} className={`${BUTTON_SECONDARY} shrink-0`}>
                Change pick
              </button>
            )}
          </div>
        ) : (
          /* Season complete — no upcoming tournaments but has standings */
          <p className="text-sm text-gray-600">{summary.total_points !== null ? "Season complete" : "No upcoming tournaments"}</p>
        )}
      </div>

      <dl className="flex flex-wrap gap-x-6 gap-y-1 border-t border-gray-200 px-5 py-3 text-sm tabular-nums">
        <div className="flex gap-1.5">
          <dt className="text-gray-600">Rank</dt>
          <dd className={summary.rank !== null && summary.rank <= 3 ? rankClass(summary.rank) : "font-semibold text-gray-900"}>
            {summary.rank !== null ? formatRank(summary.rank, summary.is_tied) : "—"}
          </dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-gray-600">Points</dt>
          <dd className="font-semibold text-gray-900">{summary.total_points !== null ? formatPoints(summary.total_points) : "—"}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-gray-600">Members</dt>
          <dd className="font-semibold text-gray-900">{summary.member_count || "—"}</dd>
        </div>
      </dl>
    </Link>
  );
}
