/**
 * StandingsTable — the season standings, on the dashboard and the standings page.
 */

import type { StandingsRow } from "../api/endpoints";
import { useAuthStore } from "../store/authStore";
import { TABLE, TABLE_HEAD } from "../styles";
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
            <StandingsTr key={row.user_id} row={row} leaderPoints={rows[0].total_points} isMe={row.user_id === currentUserId} afterGap={!shown && i === 5 && myIndex > 5} leagueId={leagueId} />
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
