/**
 * BillingSuccess — shown after a successful Stripe checkout.
 *
 * Route: /billing/success (public, outside Layout wrapper)
 *
 * Reads ?session_id and ?league_id from the URL.
 * Invalidates the leaguePurchase cache so league pages reflect the new paid status.
 *
 * If localStorage contains "pendingLeagueSchedule" (set by CreateLeague before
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
import { leaguesApi } from "../api/endpoints";
import { AuthCard } from "../components/AuthCard";
import { Spinner } from "../components/Spinner";
import { BUTTON, FOCUS, TEXT_LINK } from "../styles";

const INLINE_LINK = `font-medium underline underline-offset-4 rounded-lg ${FOCUS}`;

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
 * database. Returns true when the league is ready, false if all attempts fail.
 *
 * The Stripe webhook creates the League, Season, LeagueMember, and
 * LeaguePurchase rows atomically, but fires asynchronously after the Stripe
 * redirect — this polling loop bridges that gap.
 */
async function waitForLeagueReady(leagueId: string): Promise<boolean> {
  const maxAttempts = 10; // 10 × 2 s = 20 s maximum wait
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await leaguesApi.get(leagueId);
      return true;
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (isRetryableStatus(status) && attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      } else {
        return false;
      }
    }
  }
  return false;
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
  const queryClient = useQueryClient();
  const [scheduleWarning, setScheduleWarning] = useState(false);

  useEffect(() => {
    document.title = "Payment received — League Caddie";
  }, []);

  // leagueReady: false while waiting for the webhook-created league to appear
  // in the database. Starts true if there is no league_id in the URL (e.g.
  // renewal flow where the league already exists).
  const [leagueReady, setLeagueReady] = useState(!leagueId);
  const [readinessError, setReadinessError] = useState(false);

  // useRef guard: prevents the readiness check and schedule save from running
  // more than once per page load. React 18 Strict Mode double-invokes useEffect
  // in development; without this guard both invocations fire concurrently.
  const attempted = useRef(false);

  useEffect(() => {
    if (!leagueId || attempted.current) return;
    attempted.current = true;

    // Invalidate the purchase cache so league pages reflect paid status.
    queryClient.invalidateQueries({ queryKey: ["leaguePurchase", leagueId] });
    queryClient.invalidateQueries({ queryKey: ["purchaseEvents", leagueId] });

    // Poll until the Stripe webhook has created the league. On success, warm the
    // React Query cache for all league-related keys so the league page renders
    // correctly without a round-trip on first load.
    waitForLeagueReady(leagueId).then((ready) => {
      if (ready) {
        setLeagueReady(true);
        queryClient.invalidateQueries({ queryKey: ["league", leagueId] });
        queryClient.invalidateQueries({ queryKey: ["leagueMembers", leagueId] });
        queryClient.invalidateQueries({ queryKey: ["myLeagues"] });
        queryClient.invalidateQueries({ queryKey: ["leagueSummaries"] });
      } else {
        setReadinessError(true);
      }
    });

    // Save the schedule in parallel — it has its own retry loop for 404/402
    // and will succeed once the webhook fires.
    savePendingSchedule(leagueId).then((ok) => {
      if (!ok) setScheduleWarning(true);
    });
  }, [leagueId, queryClient]);

  const leagueHref = `/leagues/${leagueId}`;
  const manageHref = `/leagues/${leagueId}/manage`;

  // Without a league_id there is nothing to wait for or link to.
  if (!leagueId) {
    return (
      <AuthCard title="Payment received">
        <Link to="/leagues" className={`${BUTTON} w-full`}>
          Go to my leagues
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={readinessError ? "Your league isn't ready yet" : leagueReady ? "Your league is ready" : "Payment received"}>
      <p role="status" className="text-sm text-gray-600">
        {readinessError ? (
          <>
            Your payment went through. Refresh this page in a minute, or check{" "}
            <Link to="/leagues" className={`text-green-800 ${INLINE_LINK}`}>
              My leagues
            </Link>
            . If it still isn't there,{" "}
            <a href="mailto:support@league-caddie.com" className={`text-green-800 ${INLINE_LINK}`}>
              contact support
            </a>
            .
          </>
        ) : leagueReady ? (
          "Next, send your friends the invite link. You'll find it on the Manage page."
        ) : (
          "We're setting up your league. Keep this page open."
        )}
      </p>

      {/* Held back while waiting: the Manage page doesn't exist until the league does */}
      {scheduleWarning && (leagueReady || readinessError) && (
        <div role="alert" className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-4 py-3">
          <p className="font-semibold">Your tournament schedule wasn't saved</p>
          <p className="mt-1">
            {leagueReady && "Your payment went through. "}Set the schedule on the{" "}
            <Link to={manageHref} className={INLINE_LINK}>
              Manage page
            </Link>{" "}
            before anyone picks.
          </p>
        </div>
      )}

      {leagueReady ? (
        <div>
          <Link to={leagueHref} className={`${BUTTON} w-full`}>
            Go to league
          </Link>
          <Link to={manageHref} className={`${TEXT_LINK} mt-2`}>
            Get the invite link
          </Link>
        </div>
      ) : (
        !readinessError && <Spinner className="w-6 h-6 text-green-800" />
      )}
    </AuthCard>
  );
}
