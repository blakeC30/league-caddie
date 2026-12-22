/**
 * PlayoffRoundBreakdown — shows each match's picks for a playoff tournament round.
 */

import { useAuthStore } from "../../store/authStore";
import type { PlayoffRoundOut } from "../../api/endpoints";
import { TABLE_HEAD } from "../../styles";
import { formatPoints } from "../../utils";

export interface PlayoffRoundBreakdownProps {
  round: PlayoffRoundOut;
}

export function PlayoffRoundBreakdown({ round }: PlayoffRoundBreakdownProps) {
  const currentUserId = useAuthStore((s) => s.user?.id);

  // Determine if picks are visible: hidden when status is "locked" but picks arrays are all empty
  // (server enforces this until the first R1 tee time)
  const allPicksEmpty = round.pods.every((pod) => pod.picks.length === 0);
  const picksHidden = round.status === "locked" && allPicksEmpty;

  if (round.status === "drafting") {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 space-y-1">
        <p className="text-sm font-semibold text-gray-900">Rankings are open</p>
        <p className="text-sm text-gray-600">
          Golfers are assigned when the tournament starts. You’ll see everyone’s then.
        </p>
      </div>
    );
  }

  if (picksHidden) {
    return (
      <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3 space-y-1">
        <p className="text-sm font-semibold text-gray-900">Picks are hidden for now</p>
        <p className="text-sm text-gray-600">
          You’ll see everyone’s once the first golfer tees off.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {round.pods.map((pod) => {
        // Build a map from pod_member_id -> picks for easy lookup
        const picksByMemberId = new Map(
          pod.members.map((m) => [
            m.id,
            pod.picks.filter((p) => p.pod_member_id === m.id),
          ])
        );

        // Sort members: highest total_points first; null floats to bottom
        const sortedMembers = [...pod.members].sort((a, b) => {
          if (a.total_points === null && b.total_points === null) return 0;
          if (a.total_points === null) return 1;
          if (b.total_points === null) return -1;
          return b.total_points - a.total_points;
        });

        return (
          <div key={pod.id} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className={`${TABLE_HEAD} px-4 py-2.5 flex items-center justify-between text-sm`}>
              <span className="font-semibold">
                Match {pod.bracket_position}
              </span>
              {pod.status === "completed" && (
                <span className="text-green-100">
                  Final
                </span>
              )}
            </div>
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="px-4 py-2 text-left font-medium text-gray-600">Member</th>
                  <th className="px-4 py-2 text-left font-medium text-gray-600">Picks</th>
                  <th className="px-4 py-2 text-right font-medium text-gray-600">Points</th>
                </tr>
              </thead>
              <tbody>
                {sortedMembers.map((member, i) => {
                  const isMe = member.user_id === currentUserId;
                  const isWinner = pod.winner_user_id === member.user_id;
                  const picks = picksByMemberId.get(member.id) ?? [];
                  return (
                    <tr
                      key={member.id}
                      className={`border-t border-gray-100 ${
                        isMe ? "bg-green-50" : i % 2 === 0 ? "bg-white" : "bg-gray-50"
                      }`}
                    >
                      <td className="px-4 py-3 align-top">
                        <div className="flex items-center gap-1.5">
                          {isWinner && (
                            <span className="text-green-700" title="Winner">★</span>
                          )}
                          <span className={`font-medium ${isMe ? "text-green-900" : "text-gray-900"}`}>
                            {member.display_name}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        {picks.length > 0 ? (
                          <div className="space-y-0.5 text-gray-700">
                            {[...picks]
                              .sort((a, b) => a.draft_slot - b.draft_slot)
                              .map((p) => (
                                <p key={p.id}>
                                  {p.golfer_name}
                                  {p.points_earned !== null && (
                                    <span className="block sm:inline sm:ml-1.5 text-green-800 font-medium tabular-nums">
                                      {formatPoints(Math.round(p.points_earned), false)}
                                    </span>
                                  )}
                                </p>
                              ))}
                          </div>
                        ) : (
                          <span className="text-gray-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-top text-right tabular-nums font-semibold text-gray-900">
                        {member.total_points !== null
                          ? formatPoints(Math.round(member.total_points), false)
                          : <span className="text-gray-600 font-normal">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
