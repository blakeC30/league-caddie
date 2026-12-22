import { useState } from "react";
import type { League } from "../../api/endpoints";
import { useDeleteLeague } from "../../hooks/useLeague";
import { useNavigate } from "react-router-dom";
import { BUTTON_DANGER, BUTTON_SECONDARY, CARD, FOCUS, INPUT, SECTION_TITLE } from "../../styles";

export interface DangerZoneSectionProps {
  league: League | undefined;
  leagueId: string;
}

export function DangerZoneSection({ league, leagueId }: DangerZoneSectionProps) {
  const deleteLeague = useDeleteLeague();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  return (
    <section className={`${CARD} space-y-4`}>
      <h2 className={SECTION_TITLE}>Delete league</h2>
      <p className="text-sm text-gray-600">This deletes the members, picks and standings for good.</p>

      {confirming ? (
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="block text-sm text-gray-900 break-words">
              Type <span className="font-semibold">{league?.name}</span> to confirm.
            </span>
            <input
              type="text"
              autoFocus
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              className={INPUT}
            />
          </label>
          {deleteLeague.error && (
            <p role="alert" className="text-sm text-red-700">The league wasn't deleted. Try again.</p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                deleteLeague.mutate(leagueId, {
                  onSuccess: () => navigate("/leagues"),
                });
              }}
              disabled={deleteConfirmText !== league?.name || deleteLeague.isPending}
              className={`inline-flex items-center justify-center min-h-11 px-5 bg-red-700 hover:bg-red-800 disabled:opacity-40 text-white text-sm font-semibold rounded-lg transition-colors ${FOCUS}`}
            >
              {deleteLeague.isPending ? "Deleting…" : "Delete for good"}
            </button>
            <button
              type="button"
              onClick={() => { setConfirming(false); setDeleteConfirmText(""); deleteLeague.reset(); }}
              disabled={deleteLeague.isPending}
              className={BUTTON_SECONDARY}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className={BUTTON_DANGER}>
          Delete league
        </button>
      )}
    </section>
  );
}
