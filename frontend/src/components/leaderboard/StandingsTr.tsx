/**
 * StandingsTr — a single row in the season standings table.
 */

import { Link, useNavigate } from "react-router-dom";
import { useLeagueLink } from "../../hooks/useLeague";
import { FOCUS_INSET, ROW_MINE } from "../../styles";
import { formatPoints } from "../../utils";
import type { StandingsRow } from "../../api/endpoints";
import { Medal } from "../Medal";

export interface StandingsTrProps {
  row: StandingsRow;
  leaderPoints: number;
  isMe: boolean;
  /** Members were left out above this row, so its top line is thicker. */
  afterGap: boolean;
  leagueId: string;
}

export function StandingsTr({ row, leaderPoints, isMe, afterGap, leagueId }: StandingsTrProps) {
  const navigate = useNavigate();
  const picksHref = useLeagueLink(leagueId)(isMe ? "/picks" : `/picks?member=${row.user_id}`);
  const last = row.last_result;

  return (
    <tr
      onClick={() => navigate(picksHref)}
      className={`${afterGap ? "border-t-3 border-gray-300" : "border-t border-gray-200"} cursor-pointer transition-colors ${isMe ? `${ROW_MINE} hover:bg-green-100` : "bg-white hover:bg-gray-50"}`}
    >
      <td className="py-3.5">
        <Medal rank={row.rank} isTied={row.is_tied} />
      </td>
      <td className="py-3.5">
        {/* The row handles mouse clicks; this link is for the keyboard and screen readers */}
        <Link to={picksHref} onClick={(e) => e.stopPropagation()} className={`block -mx-2 -my-2 px-2 py-2 rounded-lg ${FOCUS_INSET}`}>
          <span className={`block break-words text-base text-gray-900 ${isMe ? "font-bold" : "font-semibold"}`}>
            {row.display_name}{isMe && <span className="sr-only"> (you)</span>}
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
      <td className="hidden sm:table-cell text-right tabular-nums text-base text-gray-600">
        {row.total_points < leaderPoints && formatPoints(row.total_points - leaderPoints, false)}
      </td>
      <td className="text-right tabular-nums font-bold text-base text-gray-900">
        <span className="sm:hidden">{formatPoints(row.total_points)}</span>
        <span className="hidden sm:inline">{formatPoints(row.total_points, false)}</span>
      </td>
    </tr>
  );
}
