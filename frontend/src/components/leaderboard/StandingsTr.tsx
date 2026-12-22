/**
 * StandingsTr — a single row in the season standings table.
 */

import { Link, useNavigate } from "react-router-dom";
import { FOCUS_INSET } from "../../styles";
import { formatPoints } from "../../utils";
import type { StandingsRow } from "../../api/endpoints";
import { Medal } from "../Medal";

export interface StandingsTrProps {
  row: StandingsRow;
  leaderPoints: number;
  isMe: boolean;
  leagueId: string;
}

export function StandingsTr({ row, leaderPoints, isMe, leagueId }: StandingsTrProps) {
  const navigate = useNavigate();
  const picksHref = `/leagues/${leagueId}/picks${isMe ? "" : `?member=${row.user_id}`}`;
  const first = row.rank === 1;
  const last = row.last_result;
  const size = first ? "text-lg sm:text-xl" : "text-base";

  return (
    <tr
      onClick={() => navigate(picksHref)}
      className={`border-t border-gray-200 cursor-pointer transition-colors ${isMe ? "bg-stone-100 hover:bg-stone-200" : "bg-white hover:bg-gray-50"}`}
    >
      <td className="pl-3 sm:pl-5 pr-2 py-3">
        <Medal rank={row.rank} isTied={row.is_tied} large={first} />
      </td>
      <td className={`pr-3 ${first ? "py-4" : "py-3"}`}>
        {/* The row handles mouse clicks; this link is for the keyboard and screen readers */}
        <Link to={picksHref} onClick={(e) => e.stopPropagation()} className={`block -mx-2 -my-2 px-2 py-2 rounded-lg ${FOCUS_INSET}`}>
          <span className={`block break-words text-gray-900 ${size} ${first || isMe ? "font-bold" : "font-semibold"}`}>
            {row.display_name}{isMe && " (you)"}
          </span>
          {last && (
            <span className="block text-sm text-gray-600 tabular-nums">
              {last.golfer_name ?? "No pick"},{" "}
              <span className={`whitespace-nowrap font-semibold ${last.points < 0 ? "text-red-700" : last.points > 0 ? "text-green-800" : ""}`}>
                {last.points > 0 && "+"}{formatPoints(last.points)}
              </span>
            </span>
          )}
        </Link>
      </td>
      <td className="hidden sm:table-cell px-3 text-right tabular-nums text-gray-600">
        {row.total_points < leaderPoints && formatPoints(row.total_points - leaderPoints, false)}
      </td>
      <td className={`pl-2 pr-3 sm:pr-5 text-right tabular-nums font-bold text-gray-900 ${size}`}>
        <span className="sm:hidden">{formatPoints(row.total_points)}</span>
        <span className="hidden sm:inline">{formatPoints(row.total_points, false)}</span>
      </td>
    </tr>
  );
}
