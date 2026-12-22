/**
 * Leagues — post-login landing page.
 *
 * Shows all leagues the user belongs to, plus a way to start or join one.
 * With no leagues yet, starting or joining one is the whole page.
 * Joining a league is done via an invite link shared by the league manager.
 */

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LeagueCard } from "../components/LeagueCard";
import { useLeagueSummaries, useMyRequests, useCancelMyRequest } from "../hooks/useLeague";
import { useAppConfig } from "../hooks/useAppConfig";
import { useAuthStore } from "../store/authStore";
import { SkeletonBlock } from "../components/Skeleton";
import { BUTTON, BUTTON_SECONDARY, CARD, FOCUS, INPUT, PAGE_TITLE, SECTION_TITLE } from "../styles";

export function Leagues() {
  const navigate = useNavigate();
  const { data: summaries, isLoading, isError } = useLeagueSummaries();
  const { data: pendingRequests } = useMyRequests();
  const cancelRequest = useCancelMyRequest();
  const { data: appConfig } = useAppConfig();
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    document.title = "My leagues — League Caddie";
  }, []);

  const [joinCode, setJoinCode] = useState("");
  const [withdrawLeagueId, setWithdrawLeagueId] = useState<string | null>(null);
  const withdrawLeagueName = pendingRequests?.find((r) => String(r.league_id) === withdrawLeagueId)?.league_name;

  const atLeagueCap = !!summaries && (summaries.length + (pendingRequests?.length ?? 0)) >= 5;
  const createBlocked =
    !!appConfig?.league_creation_restricted && !user?.is_platform_admin;
  const empty = summaries?.length === 0;

  function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    // Accept a full URL (e.g. https://…/join/abc123) or just the code itself.
    const raw = joinCode.trim();
    const code = raw.includes("/join/") ? raw.split("/join/").pop()! : raw;
    if (code) navigate(`/join/${code}`);
  }

  return (
    <div className="space-y-8">
      <h1 className={PAGE_TITLE}>
        {empty && !createBlocked && !atLeagueCap ? "Start or join a league" : "My leagues"}
      </h1>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className={`${CARD} space-y-4`}>
              <SkeletonBlock className="h-5 w-40" />
              <SkeletonBlock className="h-6 w-48" />
              <SkeletonBlock className="h-4 w-56" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <p role="alert" className="text-sm text-red-700">Your leagues couldn't be loaded. Refresh the page to try again.</p>
      ) : summaries && summaries.length > 0 ? (
        <div className={summaries.length === 1 ? "" : "grid gap-4 sm:grid-cols-2"}>
          {summaries.map((s) => (
            <LeagueCard key={s.league_id} summary={s} />
          ))}
        </div>
      ) : null}

      {/* Pending join requests */}
      {pendingRequests && pendingRequests.length > 0 && (
        <section className="space-y-3">
          <h2 className={SECTION_TITLE}>Waiting for approval</h2>
          <ul className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-200">
            {pendingRequests.map((req) => (
              <li key={String(req.league_id)} className="flex items-center justify-between gap-4 pl-5 pr-3 py-2">
                <span className="min-w-0 break-words text-sm font-medium text-gray-900">{req.league_name}</span>
                <button
                  type="button"
                  onClick={() => setWithdrawLeagueId(String(req.league_id))}
                  disabled={cancelRequest.isPending}
                  className={`shrink-0 min-h-11 px-2 text-sm font-medium text-red-700 underline-offset-4 hover:underline disabled:opacity-40 rounded-lg ${FOCUS}`}
                >
                  Withdraw request
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Start / join. The main thing on the page when the list is empty, a quiet row under it otherwise. */}
      {atLeagueCap ? (
        <p className="border-t border-gray-200 pt-6 text-sm text-gray-600">
          You're in 5 leagues, the most allowed, counting requests you're waiting on. Leave one or withdraw a request to add another.
        </p>
      ) : (
        <div className={empty ? "grid gap-4 sm:grid-cols-2" : "flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-t border-gray-200 pt-6"}>
          {createBlocked ? (
            <p className="text-sm text-gray-600">
              New leagues aren't open to the public yet. You can still join one with an invite.
            </p>
          ) : (
            <section className={empty ? `${CARD} flex flex-col items-start gap-4` : ""}>
              {empty && (
                <div className="flex-1 space-y-1">
                  <h2 className={SECTION_TITLE}>Start a league</h2>
                  <p className="text-sm text-gray-600">
                    Choose the tournaments, pay once for the season and invite your friends. They play free.
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={() => navigate("/leagues/new")}
                className={empty ? `${BUTTON} w-full sm:w-auto` : BUTTON_SECONDARY}
              >
                Start a league
              </button>
            </section>
          )}

          <section className={empty ? `${CARD} space-y-4` : "sm:w-96"}>
            {empty && (
              <div className="space-y-1">
                <h2 className={SECTION_TITLE}>Join a league</h2>
                <p className="text-sm text-gray-600">Paste the invite link or code you were sent.</p>
              </div>
            )}
            <form onSubmit={handleJoin} className="flex gap-2">
              <input
                type="text"
                aria-label="Invite link or code"
                placeholder="Invite link or code"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                className={INPUT}
              />
              <button type="submit" disabled={!joinCode.trim()} className={`${BUTTON_SECONDARY} shrink-0`}>
                Continue
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Withdraw confirmation */}
      {withdrawLeagueId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="withdraw-title"
          onKeyDown={(e) => { if (e.key === "Escape") setWithdrawLeagueId(null); }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
        >
          <div className="bg-white rounded-xl shadow-lg w-full max-w-sm p-5 sm:p-6 space-y-4">
            <h2 id="withdraw-title" className={SECTION_TITLE}>Withdraw your request?</h2>
            <p className="text-sm text-gray-600">
              You won't join {withdrawLeagueName} unless you ask again.
            </p>
            {cancelRequest.isError && (
              <p role="alert" className="text-sm text-red-700">Your request couldn't be withdrawn. Try again.</p>
            )}
            <div className="flex justify-end gap-3">
              <button type="button" autoFocus onClick={() => setWithdrawLeagueId(null)} className={BUTTON_SECONDARY}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  cancelRequest.mutate(withdrawLeagueId, {
                    onSuccess: () => setWithdrawLeagueId(null),
                  });
                }}
                disabled={cancelRequest.isPending}
                className={`inline-flex items-center justify-center min-h-11 px-5 bg-red-700 hover:bg-red-800 disabled:opacity-40 text-white text-sm font-semibold rounded-lg transition-colors ${FOCUS}`}
              >
                {cancelRequest.isPending ? "Withdrawing…" : "Withdraw"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
