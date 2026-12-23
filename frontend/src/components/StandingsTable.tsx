/**
 * StandingsTable — the season standings, on the dashboard and the standings page.
 */

import { Fragment } from "react";
import type { StandingsRow } from "../api/endpoints";
import { useAuthStore } from "../store/authStore";
import { TABLE, TABLE_HEAD } from "../styles";
import { formatOrdinal } from "../utils";
import { StandingsTr } from "./leaderboard/StandingsTr";

interface Props {
  leagueId: string;
  /** Everyone, best first. */
  rows: StandingsRow[];
  /** The rows of the current page or search. Without it: the top five, then you. */
  shown?: StandingsRow[];
}

export function StandingsTable({ leagueId, rows, shown }: Props) {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const myIndex = rows.findIndex((r) => r.user_id === currentUserId);
  const visible = shown ?? rows.filter((_, i) => i < 5 || i === myIndex);
  // The members left out between fifth place and you
  const skipped = shown ? [] : rows.slice(5, Math.max(myIndex, 5));
  const from = skipped[0]?.rank;
  const to = skipped[skipped.length - 1]?.rank;

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className={TABLE}>
        <thead className={TABLE_HEAD}>
          <tr>
            <th className="w-14 sm:w-18 text-left">Rank</th>
            <th className="text-left">Member</th>
            <th className="hidden sm:table-cell text-right">Behind leader</th>
            <th className="text-right">Points</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((row, i) => (
            <Fragment key={row.user_id}>
              {i === 5 && from !== undefined && to !== undefined && (
                <tr className="border-t border-gray-200">
                  <td colSpan={4} className="px-3 sm:px-5 py-2 text-sm text-gray-600">
                    {formatOrdinal(from)}{to !== from && ` to ${formatOrdinal(to)}`}
                  </td>
                </tr>
              )}
              <StandingsTr row={row} leaderPoints={rows[0].total_points} isMe={row.user_id === currentUserId} leagueId={leagueId} />
            </Fragment>
          ))}
          {visible.length === 0 && (
            <tr>
              <td colSpan={4} className="px-3 sm:px-5 py-6 text-sm text-gray-600">
                {rows.length > 0
                  ? "No members match your search."
                  : "No standings yet. Points are added when a tournament’s prize money is official."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
