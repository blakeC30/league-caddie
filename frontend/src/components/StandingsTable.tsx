/**
 * StandingsTable — displays league standings rows.
 */

import { useParams } from "react-router-dom";
import type { StandingsRow } from "../api/endpoints";
import { useAuthStore } from "../store/authStore";
import { TABLE_HEAD } from "../styles";
import { StandingsTr } from "./leaderboard/StandingsTr";

interface Props {
  rows: StandingsRow[];
  limit?: number; // show only top N rows (undefined = all)
}

export function StandingsTable({ rows, limit }: Props) {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const { leagueId } = useParams<{ leagueId: string }>();
  const displayed = limit ? rows.slice(0, limit) : rows;

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="min-w-full text-sm">
        <thead className={TABLE_HEAD}>
          <tr>
            <th className="px-4 py-2.5 text-left font-medium w-12">Pos</th>
            <th className="px-4 py-2.5 text-left font-medium">Member</th>
            <th className="px-4 py-2.5 text-right font-medium">Points</th>
          </tr>
        </thead>
        <tbody>
          {displayed.map((row, i) => (
            <StandingsTr key={row.user_id} row={row} isMe={row.user_id === currentUserId} stripe={i % 2 !== 0} leagueId={leagueId} />
          ))}
          {displayed.length === 0 && (
            <tr>
              <td colSpan={3} className="px-4 py-6 text-gray-600">
                No standings yet. They appear once a tournament is complete.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
