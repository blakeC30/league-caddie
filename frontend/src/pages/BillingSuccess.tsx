/**
 * BillingSuccess — shown after a successful Stripe checkout.
 *
 * Route: /billing/success (public, outside Layout wrapper)
 *
 * Reads ?session_id and ?league_id from the URL, plus ?new=1 for a new league or ?season=YEAR
 * when an existing league paid for its next season.
 * Invalidates the leaguePurchase cache so league pages reflect the new paid status.
 *
 * For a new league, if localStorage contains "pendingLeagueSchedule" (set by CreateLeague before
 * redirecting to Stripe), this page saves it via leaguesApi.updateTournaments.
 *
 * League-readiness check (up to 10 attempts, 2s between each):
 *   Polls GET /leagues/{id} until the Stripe webhook has fired and created the
 *   league + member + purchase rows atomically in the database. The "Go to
 *   league" button is hidden until the league is confirmed ready, preventing
 *   the race condition where the user navigates before the webhook has processed.
 *   On success, related caches (league, leagueMembers, myLeagues) are invalidated
 *   so the league page renders with fresh data immediately.
 *
 * Schedule-save retry policy (up to 3 attempts, 2s between each):
 *   Runs in parallel with the readiness check — it has its own retry loop for
 *   404/402 so it will succeed once the webhook fires.
 *   - 404: league not created yet — webhook may still be in flight
 *   - 402: purchase not yet recorded — webhook may still be in flight
 *   - 5xx: transient server error
 *   Any other error (e.g. 422 bad data, 403 wrong user) gives up immediately.
 *   Clears localStorage on success or after all retries are exhausted.
 *
 * A useRef guard ensures both the readiness check and the schedule save are
 * attempted exactly once per page load, even in React 18 Strict Mode (which
 * double-invokes useEffect in development).
 *
 * If the schedule save ultimately fails, a visible warning is shown so the user
 * knows to set their tournament schedule manually from the Manage page.
 */

import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { leaguesApi, type League } from "../api/endpoints";
import { AuthCard } from "../components/AuthCard";
import { Spinner } from "../components/Spinner";
import { BUTTON, BUTTON_SECONDARY, FOCUS } from "../styles";

const INLINE_LINK = `font-medium text-green-800 underline underline-offset-4 rounded-lg ${FOCUS}`;

/**
 * Returns true if the HTTP status code is worth retrying:
 *   - 404: league/purchase row not yet created (webhook in flight)
 *   - 402: payment not yet recorded (webhook in flight)
 *   - 5xx: transient server error
 */
function isRetryableStatus(status: number | undefined): boolean {
  if (status === undefined) return false;
  return status === 404 || status === 402 || status >= 500;
}

/**
 * Polls GET /leagues/{id} until the webhook-created league row exists in the
 * database. Returns the league when it is ready, null if all attempts fail.
 *
 * The Stripe webhook creates the League, Season, LeagueMember, and
 * LeaguePurchase rows atomically (or starts the next season of an existing league), but fires asynchronously after the Stripe
 * redirect — this polling loop bridges that gap.
 */
async function waitForLeagueReady(leagueId: string, season: number): Promise<League | null> {
  const maxAttempts = 10; // 10 × 2 s = 20 s maximum wait
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const league = await leaguesApi.get(leagueId);
      if ((league.season_year ?? 0) >= season) return league;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (isRetryableStatus(status) && attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      } else {
        return null;
      }
    }
  }
  return null;
}

/**
 * Attempts to save the pending tournament schedule from localStorage.
 * Returns true if saved successfully (or nothing to save), false if all retries failed.
 */
async function savePendingSchedule(leagueId: string): Promise<boolean> {
  const raw = localStorage.getItem("pendingLeagueSchedule");
  if (!raw) return true;

  let schedule: { tournament_id: string; multiplier: number | null; is_playoff: boolean }[];
  try {
    schedule = JSON.parse(raw);
  } catch {
    localStorage.removeItem("pendingLeagueSchedule");
    return true;
  }

  if (!schedule.length) {
    localStorage.removeItem("pendingLeagueSchedule");
    return true;
  }

  const maxRetries = 3;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      await leaguesApi.updateTournaments(leagueId, schedule);
      localStorage.removeItem("pendingLeagueSchedule");
      return true;
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (isRetryableStatus(status) && attempt < maxRetries - 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      } else {
        // Non-retryable error or retries exhausted — clear localStorage so
        // the user isn't stuck in a retry loop on refresh.
        localStorage.removeItem("pendingLeagueSchedule");
        return false;
      }
    }
  }
  return false;
}

export function BillingSuccess() {
  const [searchParams] = useSearchParams();
  const leagueId = searchParams.get("league_id");
  const isNew = searchParams.get("new") === "1";
  const season = Number(searchParams.get("season"));
  const queryClient = useQueryClient();
  const [scheduleWarning, setScheduleWarning] = useState(false);

  useEffect(() => {
    document.title = "Payment received — League Caddie";
  }, []);

  // Null while waiting for the webhook-created league to appear in the database.
  const [league, setLeague] = useState<League | null>(null);
  const [readinessError, setReadinessError] = useState(false);
  const [copyResult, setCopyResult] = useState<"" | "copied" | "failed">("");

  // useRef guard: prevents the readiness check and schedule save from running
  // more than once per page load. React 18 Strict Mode double-invokes useEffect
  // in development; without this guard both invocations fire concurrently.
  const attempted = useRef(false);

  useEffect(() => {
    if (!leagueId || attempted.current) return;
    attempted.current = true;

    // Poll until the Stripe webhook has created the league. On success, warm the
    // React Query cache for all league-related keys so the league page renders
    // correctly without a round-trip on first load.
    waitForLeagueReady(leagueId, season).then((ready) => {
      if (ready) {
        setLeague(ready);
        queryClient.invalidateQueries();
      } else {
        setReadinessError(true);
      }
    });

    // Save the schedule in parallel — it has its own retry loop for 404/402
    // and will succeed once the webhook fires.
    // An existing league keeps the schedule it has.
    if (isNew) {
      savePendingSchedule(leagueId).then((ok) => {
        if (!ok) setScheduleWarning(true);
      });
    }
  }, [leagueId, isNew, season, queryClient]);

  // Without a league_id there is nothing to wait for or link to.
  if (!leagueId) {
    return (
      <AuthCard title="Payment received">
        <Link to="/leagues" className={`${BUTTON} w-full`}>
          Go to My Leagues
        </Link>
      </AuthCard>
    );
  }

  const inviteUrl = league && `${window.location.origin}/join/${league.invite_code}`;

  async function copyInviteLink() {
    try {
      await navigator.clipboard.writeText(inviteUrl!);
      setCopyResult("copied");
    } catch {
      setCopyResult("failed");
    }
  }

  return (
    <AuthCard
      tone={readinessError ? "redo" : "go"}
      title={readinessError ? season ? "Your season isn't ready yet" : "Your league isn't ready yet" : league ? season ? `Your ${season} season is ready` : "Your league is ready" : "Payment received"}
      intro={
        <span role="status">
          {readinessError
            ? "Your payment went through."
            : league
            ? season ? "Everyone in your league is in it already. Look over the schedule before the first tournament." : "Send your friends the invite link and they can join for free."
            : season ? "We're setting up your season. Keep this page open." : "We're setting up your league. Keep this page open."}
        </span>
      }
    >
      {/* Held back while waiting: the Manage page doesn't exist until the league does */}
      {scheduleWarning && (league || readinessError) && (
        <div role="alert" className="text-sm text-gray-900 border border-red-300 rounded-lg px-4 py-3">
          <p className="font-semibold text-red-700">Your tournament schedule wasn't saved</p>
          <p className="mt-1">
            {league && "Your payment went through. "}Set the schedule on the{" "}
            <Link to={`/leagues/${leagueId}/manage`} className={INLINE_LINK}>
              Manage page
            </Link>{" "}
            before anyone picks.
          </p>
        </div>
      )}

      {readinessError ? (
        <p className="text-sm text-gray-600">
          Refresh this page in a minute, or check{" "}
          <Link to="/leagues" className={INLINE_LINK}>
            My Leagues
          </Link>
          . If it still isn't there,{" "}
          <a href="mailto:support@league-caddie.com" className={INLINE_LINK}>
            contact support
          </a>
          .
        </p>
      ) : league && season ? (
        <div className="space-y-3">
          <Link to={`/leagues/${leagueId}/manage`} className={`${BUTTON} w-full`}>
            Check the schedule
          </Link>
          <Link to={`/leagues/${leagueId}`} className={`${BUTTON_SECONDARY} w-full`}>
            Go to league
          </Link>
        </div>
      ) : league ? (
        <>
          <p className="text-sm text-gray-900 break-all">{inviteUrl}</p>
          <div className="space-y-3">
            <button onClick={copyInviteLink} className={`${BUTTON} w-full`}>
              Copy invite link
            </button>
            <p role="status" className={`text-sm font-semibold empty:hidden ${copyResult === "failed" ? "text-red-700" : "text-green-800"}`}>
              {copyResult === "copied" && "Link copied. Paste it into a message to your friends."}
              {copyResult === "failed" && "The link wasn't copied. Select it above and copy it."}
            </p>
            <Link to={`/leagues/${leagueId}`} className={`${BUTTON_SECONDARY} w-full`}>
              Go to league
            </Link>
          </div>
        </>
      ) : (
        <Spinner className="w-6 h-6 text-green-800" />
      )}
    </AuthCard>
  );
}
