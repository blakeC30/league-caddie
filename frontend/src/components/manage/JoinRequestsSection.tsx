import { useState } from "react";
import type { League, LeagueMember } from "../../api/endpoints";
import {
  useApproveRequest,
  useDenyRequest,
  useUpdateLeague,
} from "../../hooks/useLeague";
import { BUTTON, BUTTON_DANGER, BUTTON_SECONDARY, CARD, SECTION_TITLE } from "../../styles";
import { LoadError } from "../LoadError";
import type { ConfirmModalState } from "./shared";

export interface JoinRequestsSectionProps {
  league: League | undefined;
  leagueId: string;
  pendingRequests: LeagueMember[] | undefined;
  loadFailed: boolean;
  onRetry: () => void;
  onConfirm: (modal: ConfirmModalState) => void;
}

export function JoinRequestsSection({
  league,
  leagueId,
  pendingRequests,
  loadFailed,
  onRetry,
  onConfirm,
}: JoinRequestsSectionProps) {
  const approveRequest = useApproveRequest(leagueId);
  const denyRequest = useDenyRequest(leagueId);
  const updateLeague = useUpdateLeague(leagueId);
  const [approveError, setApproveError] = useState("");

  if (loadFailed && !pendingRequests) return <LoadError what="your join requests" onRetry={onRetry} />;

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className={SECTION_TITLE}>
          Join requests{!!pendingRequests?.length && ` (${pendingRequests.length})`}
        </h2>
        {league && (
          <button
            type="button"
            onClick={() =>
              updateLeague.mutate({ accepting_requests: !league.accepting_requests })
            }
            disabled={updateLeague.isPending}
            className={BUTTON_SECONDARY}
          >
            {league.accepting_requests ? "Pause requests" : "Reopen requests"}
          </button>
        )}
      </div>
      {league && !league.accepting_requests ? (
        <p className="text-sm text-gray-600">
          Requests are paused. Anyone who opens the invite link is told the league isn't taking new members.
          {!league.auto_accept_requests && " You can still approve or deny people who already asked."}
        </p>
      ) : league?.auto_accept_requests && (
        <p className="text-sm text-gray-600">New members join right away, without your approval.</p>
      )}
      {!pendingRequests ? (
        <p role="status" className="text-sm text-gray-600">Loading join requests…</p>
      ) : pendingRequests.length === 0 ? (
        !league?.auto_accept_requests && <p className="text-sm text-gray-600">Nobody is waiting to join.</p>
      ) : (
        <ul className="[&>:last-child]:pb-0 border-t border-gray-200 divide-y divide-gray-200">
          {pendingRequests.map((r) => (
            <li key={r.user_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
              <div className="flex-1 basis-32 min-w-0">
                <p className="text-sm font-semibold text-gray-900 break-words">{r.user.display_name}</p>
                <p className="text-sm text-gray-600 break-words">{r.user.email}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Approve ${r.user.display_name}`}
                  onClick={() => {
                    onConfirm({
                      title: `Approve ${r.user.display_name}?`,
                      message: `${r.user.display_name} (${r.user.email}) will be added as a member of this league.`,
                      confirmLabel: "Approve",
                      onConfirm: () => {
                        setApproveError("");
                        approveRequest.mutate(r.user_id, {
                          onError: (err) => {
                            const msg = (err as { response?: { data?: { detail?: string } } })
                              ?.response?.data?.detail;
                            setApproveError(msg ?? "The request wasn't approved. Try again.");
                          },
                        });
                      },
                    });
                  }}
                  disabled={approveRequest.isPending}
                  className={BUTTON}
                >
                  Approve
                </button>
                <button
                  type="button"
                  aria-label={`Deny ${r.user.display_name}`}
                  onClick={() => {
                    onConfirm({
                      title: `Deny ${r.user.display_name}'s request?`,
                      message: "They won't be told. They can ask to join again.",
                      confirmLabel: "Deny",
                      danger: true,
                      onConfirm: () => denyRequest.mutate(r.user_id),
                    });
                  }}
                  disabled={denyRequest.isPending}
                  className={BUTTON_DANGER}
                >
                  Deny
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {approveError && (
        <p role="alert" className="text-sm text-red-700">{approveError}</p>
      )}
      {denyRequest.isError && (
        <p role="alert" className="text-sm text-red-700">The request wasn't denied. Try again.</p>
      )}
      {updateLeague.isError && (
        <p role="alert" className="text-sm text-red-700">That change wasn't saved. Try again.</p>
      )}
    </section>
  );
}
