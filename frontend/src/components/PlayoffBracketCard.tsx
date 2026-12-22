/**
 * PlayoffBracketCard — a single match (a "pod" in the API) in the playoff bracket.
 *
 * Displays members with their seed, points, and status (winner / eliminated /
 * current user). Links to the pick page when the user is in this match and
 * rankings are open.
 */

import { Link } from "react-router-dom";
import { PlayoffPodOut } from "../api/endpoints";
import { BUTTON } from "../styles";
import { formatPoints } from "../utils";

interface PlayoffBracketCardProps {
  pod: PlayoffPodOut;
  leagueId: string;
  currentUserId: string;
  /** "Quarterfinal 1", "Semifinal 2", "Final" */
  title: string;
  picksPerPlayer: number;
}

export function PlayoffBracketCard({
  pod,
  leagueId,
  currentUserId,
  title,
  picksPerPlayer,
}: PlayoffBracketCardProps) {
  // Sort members by seed ascending (seed 1 = best regular-season rank)
  const sortedMembers = [...pod.members].sort((a, b) => a.seed - b.seed);

  const currentUserInPod = pod.members.some((m) => m.user_id === currentUserId);
  const isDrafting = pod.status === "drafting";
  const totalSlots = picksPerPlayer * pod.members.length;

  return (
    <div className={`bg-white rounded-xl overflow-hidden min-w-[220px] w-full ${currentUserInPod ? "ring-3 ring-green-600" : "border border-gray-200"}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 bg-green-800 px-4 py-2.5 text-sm text-white">
        <span className="font-semibold">{title}</span>
        {isDrafting && <span className="text-green-100">Rankings open</span>}
      </div>

      <div className="divide-y divide-gray-200">
        {sortedMembers.map((member) => {
          const isWinner = pod.winner_user_id === member.user_id;
          const points = member.total_points;

          return (
            <div
              key={member.user_id}
              className={`flex items-center gap-3 px-4 py-3 text-gray-900 ${member.is_eliminated && !isWinner ? "bg-gray-50" : ""}`}
            >
              <span className="w-4 shrink-0 text-sm tabular-nums text-gray-600">{member.seed}</span>
              <span className={`relative min-w-0 flex-1 truncate ${isWinner ? "font-bold" : "font-medium"}`}>
                {member.display_name}
                {member.user_id === currentUserId && " (you)"}
                {isWinner && <span className="sr-only">, won</span>}
              </span>
              <span className={`shrink-0 font-bold tabular-nums ${points === null ? "text-gray-600" : points < 0 ? "text-red-700" : "text-green-800"}`}>
                {formatPoints(points === null ? null : Math.round(points), false)}
              </span>
            </div>
          );
        })}
      </div>

      {isDrafting && (
        <div className="border-t border-gray-200 px-4 py-3">
          <p className="text-sm text-gray-600 text-balance">
            Rank {totalSlots} golfers. Each member gets {picksPerPlayer}.
          </p>
          {currentUserInPod && (
            <Link to={`/leagues/${leagueId}/pick`} className={`${BUTTON} mt-3 w-full`}>
              Rank your golfers
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
