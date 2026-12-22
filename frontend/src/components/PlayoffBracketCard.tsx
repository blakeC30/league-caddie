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

interface PlayoffBracketCardProps {
  pod: PlayoffPodOut;
  leagueId: string;
  currentUserId: string;
  roundNumber: number;
  picksPerPlayer: number;
}

function WinnerStar() {
  return (
    <svg
      className="w-3.5 h-3.5 text-green-700 shrink-0"
      fill="currentColor"
      viewBox="0 0 24 24"
      role="img"
      aria-label="Winner"
    >
      <path d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
    </svg>
  );
}

export function PlayoffBracketCard({
  pod,
  leagueId,
  currentUserId,
  roundNumber,
  picksPerPlayer,
}: PlayoffBracketCardProps) {
  // Sort members by seed ascending (seed 1 = best regular-season rank)
  const sortedMembers = [...pod.members].sort((a, b) => a.seed - b.seed);

  const currentUserInPod = pod.members.some((m) => m.user_id === currentUserId);
  const isDrafting = pod.status === "drafting";
  const totalSlots = picksPerPlayer * pod.members.length;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 min-w-[220px] w-full">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-x-2 mb-3">
        <span className="text-sm font-medium text-gray-600">
          Round {roundNumber}, match {pod.bracket_position}
        </span>
        {isDrafting && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-600" aria-hidden="true" />
            Rankings open
          </span>
        )}
      </div>

      {/* Members */}
      <div className="space-y-1">
        {sortedMembers.map((member) => {
          const isWinner = pod.winner_user_id === member.user_id;
          const isEliminated = member.is_eliminated;
          const isCurrentUser = member.user_id === currentUserId;

          return (
            <div
              key={member.user_id}
              className={[
                "flex items-center gap-2 px-2 py-2 rounded-lg",
                isWinner ? "bg-green-50" : "",
                isEliminated && !isWinner ? "text-gray-600" : "text-gray-900",
              ].join(" ")}
            >
              {/* Seed badge */}
              <span className="text-sm text-gray-600 w-5 shrink-0 tabular-nums">
                {member.seed}
              </span>

              {/* Name */}
              <span
                className={[
                  "text-sm flex-1 truncate",
                  isCurrentUser || isWinner ? "font-semibold" : "font-medium",
                ].join(" ")}
              >
                {member.display_name}
              </span>

              {/* Points or winner trophy */}
              <div className="flex items-center gap-1 shrink-0">
                {isWinner && <WinnerStar />}
                <span className="text-sm font-semibold tabular-nums">
                  {member.total_points !== null
                    ? `$${member.total_points.toLocaleString()}`
                    : "—"}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* How many golfers to rank */}
      {isDrafting && (
        <p className="mt-2 text-sm text-gray-600 text-balance">
          Rank {totalSlots} golfers. Each member gets {picksPerPlayer}.
        </p>
      )}

      {/* CTA: go to pick page to submit rankings if user is in this pod and draft is open */}
      {currentUserInPod && isDrafting && (
        <Link
          to={`/leagues/${leagueId}/pick`}
          className={`${BUTTON} mt-3 w-full`}
        >
          Rank your golfers
        </Link>
      )}
    </div>
  );
}
