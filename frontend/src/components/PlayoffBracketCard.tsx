/**
 * PlayoffBracketCard — one playoff match for the landing page's example bracket.
 * Mirrors the match cards in PlayoffBracket.tsx.
 */

import { PlayoffPodOut } from "../api/endpoints";
import { formatPoints } from "../utils";

export function PlayoffBracketCard({ pod, title }: { pod: PlayoffPodOut; title: string }) {
  return (
    <div className="bg-white rounded-xl overflow-hidden min-w-[220px] w-full border border-gray-200">
      <p className="bg-green-800 px-4 py-2.5 text-sm font-semibold text-white">{title}</p>
      <div className="divide-y divide-gray-200">
        {pod.members.map((member) => (
          <div key={member.user_id} className={`flex items-center gap-3 px-4 py-3 text-gray-900 ${member.is_eliminated ? "bg-gray-50" : ""}`}>
            <span className="w-4 shrink-0 text-sm tabular-nums text-gray-600">{member.seed}</span>
            <span className={`min-w-0 flex-1 truncate ${pod.winner_user_id === member.user_id ? "font-bold" : "font-medium"}`}>
              {member.display_name}
            </span>
            {member.total_points !== null && (
              <span className="shrink-0 font-bold tabular-nums text-green-800">{formatPoints(member.total_points, false)}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
