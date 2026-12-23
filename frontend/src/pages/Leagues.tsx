/**
 * Leagues — post-login landing page.
 *
 * Shows all leagues the user belongs to, plus a way to start or join one.
 * With no leagues yet, starting or joining one is the whole page.
 * Joining a league is done via an invite link shared by the league manager.
 */

import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { LeagueSummary } from "../api/endpoints";
import { LeagueCard } from "../components/LeagueCard";
import { LoadError } from "../components/LoadError";
import { Modal } from "../components/Modal";
import { useAtLeagueCap, useLeagueSummaries, useMyRequests, useCancelMyRequest, usePastLeagues } from "../hooks/useLeague";
import { useAppConfig } from "../hooks/useAppConfig";
import { useAuthStore } from "../store/authStore";
import { SkeletonBlock } from "../components/Skeleton";
import { BUTTON_ON_DARK, BUTTON_SECONDARY, CARD, FOCUS, INPUT, PAGE_TITLE, SECTION_TITLE, TEXT_LINK } from "../styles";

/** True when the member can still pick, or rank golfers for a playoff round, and hasn't. */
function needsPick(s: LeagueSummary): boolean {
  const t = s.current_tournament;
  if (!t || !s.pick_window_open || s.playoff_scoring_pending) return false;
  if (s.is_playoff_week) return s.is_in_playoffs && !s.playoff_rankings_saved && s.my_playoff_picks.length === 0 && t.status === "scheduled";
  return !s.my_pick && (t.status === "scheduled" || !t.all_r1_teed_off);
}

export function Leagues() {
  const navigate = useNavigate();
  const { data: summaries, isLoading, isError, refetch } = useLeagueSummaries();
  const { data: pendingRequests } = useMyRequests();
  const cancelRequest = useCancelMyRequest();
  const { data: appConfig } = useAppConfig();
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    document.title = "My Leagues — League Caddie";
  }, []);

  const [joinCode, setJoinCode] = useState("");
  const [withdrawLeagueId, setWithdrawLeagueId] = useState<string | null>(null);
  const withdrawLeagueName = pendingRequests?.find((r) => String(r.league_id) === withdrawLeagueId)?.league_name;

  const atLeagueCap = useAtLeagueCap();
  const { data: pastLeagues = [] } = usePastLeagues();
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
    <div className="space-y-6">
      <h1 className={PAGE_TITLE}>
        {empty && !createBlocked && !atLeagueCap ? "Start or join a league" : "My Leagues"}
      </h1>

      {isLoading ? (
        <div className="grid gap-5 md:grid-cols-2">
          {Array.from({ length: 2 }, (_, i) => (
            <SkeletonBlock key={i} className="h-72" />
          ))}
        </div>
      ) : isError ? (
        <LoadError what="your leagues" onRetry={refetch} />
      ) : summaries && summaries.length > 0 ? (
        <div className="grid gap-5 md:grid-cols-2">
          {[...summaries].sort((a, b) => Number(needsPick(b)) - Number(needsPick(a))).map((s) => (
            <LeagueCard key={s.league_id} summary={s} needsPick={needsPick(s)} />
          ))}
        </div>
      ) : null}

      {/* Pending join requests */}
      {pendingRequests && pendingRequests.length > 0 && (
        <section className="space-y-3 pt-2">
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

      {atLeagueCap ? (
        <p className="border-t border-gray-200 pt-6 text-sm text-gray-600">
          You're in 5 leagues, the most allowed, counting requests you're waiting on. Leave one or withdraw a request to add another.
        </p>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {createBlocked ? (
            <p className="text-sm text-gray-600 md:col-span-2">
              New leagues aren't open to the public yet. You can still join one with an invite.
            </p>
          ) : (
            <section
              className={`flex flex-col items-start justify-between gap-4 ${empty ? "rounded-xl bg-green-800 p-5 sm:p-6 text-white" : CARD}`}
            >
              <div className="space-y-1">
                <h2 className="font-display text-lg leading-tight font-bold">Start a league</h2>
                <p className={`text-sm ${empty ? "text-green-100" : "text-gray-600"}`}>
                  Choose the tournaments, pay once for the season and invite your friends. They play free.
                </p>
              </div>
              <Link to="/leagues/new" className={empty ? BUTTON_ON_DARK : BUTTON_SECONDARY}>Start a league</Link>
            </section>
          )}

          <section className={`${CARD} flex flex-col justify-between gap-4`}>
            <div className="space-y-1">
              <h2 className={SECTION_TITLE}>Join a league</h2>
              <p className="text-sm text-gray-600">Paste the invite link or code you were sent.</p>
            </div>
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

      {pastLeagues.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className={SECTION_TITLE}>Past leagues</h2>
          <ul className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-200">
            {pastLeagues.map((l) => (
              <li key={`${l.league_id}-${l.season_year}`} className="px-5 py-2">
                <Link to={`/leagues/${l.league_id}?season=${l.season_year}`} className={TEXT_LINK}>
                  <span className="min-w-0 break-words">{l.name}, {l.season_year}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {withdrawLeagueId && (
        <Modal title="Withdraw your request?" onClose={() => setWithdrawLeagueId(null)}>
          <p className="text-sm text-gray-600">You won't join {withdrawLeagueName} unless you ask again.</p>
          {cancelRequest.isError && (
            <p role="alert" className="text-sm text-red-700">Your request couldn't be withdrawn. Try again.</p>
          )}
          <div className="flex justify-end gap-3">
            <button type="button" autoFocus onClick={() => setWithdrawLeagueId(null)} className={BUTTON_SECONDARY}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => cancelRequest.mutate(withdrawLeagueId, { onSuccess: () => setWithdrawLeagueId(null) })}
              disabled={cancelRequest.isPending}
              className={`inline-flex items-center justify-center min-h-11 px-5 bg-red-700 hover:bg-red-800 disabled:opacity-40 text-white text-sm font-semibold rounded-lg transition-colors ${FOCUS}`}
            >
              {cancelRequest.isPending ? "Withdrawing…" : "Withdraw"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
