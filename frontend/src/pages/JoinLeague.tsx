/**
 * JoinLeague — landing page for invite links.
 *
 * The outer component handles the auth gate: unauthenticated users are sent
 * to /login?next=/join/:inviteCode and returned here after signing in or
 * creating an account. Once authenticated, JoinLeagueForm renders and handles
 * the actual preview + confirm flow.
 *
 * Splitting into two components keeps React hook call order consistent —
 * JoinLeagueForm's hooks are never called for unauthenticated visitors.
 *
 * States (inside JoinLeagueForm):
 *   - Loading: fetching preview
 *   - Invalid link: 404 from preview fetch
 *   - Couldn't load: any other failed preview fetch, with a retry
 *   - Already approved: show "already a member" card with link to league
 *   - Pending: show status + option to cancel the request
 *   - No relationship: show confirm/cancel form
 */

import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useAuthStore } from "../store/authStore";
import { useJoinByCode, useJoinPreview, useCancelMyRequest, useAtLeagueCap } from "../hooks/useLeague";
import { AuthCard, AuthError } from "../components/AuthCard";
import { Spinner } from "../components/Spinner";
import { BUTTON, BUTTON_DANGER, BUTTON_SECONDARY, TEXT_LINK } from "../styles";

export function JoinLeague() {
  const { inviteCode } = useParams<{ inviteCode: string }>();
  const { token, bootstrapping } = useAuth();

  useEffect(() => {
    document.title = "Join league — League Caddie";
  }, []);

  if (bootstrapping) {
    return (
      <AuthCard title="Opening your invite">
        <Spinner className="w-6 h-6 text-green-800" />
      </AuthCard>
    );
  }

  if (!token) {
    return <Navigate to={`/login?next=/join/${inviteCode}`} replace />;
  }

  return <JoinLeagueForm inviteCode={inviteCode!} />;
}

function JoinLeagueForm({ inviteCode }: { inviteCode: string }) {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const { data: preview, isLoading, error, refetch } = useJoinPreview(inviteCode);
  const joinByCode = useJoinByCode();
  const cancelRequest = useCancelMyRequest();
  const [submitted, setSubmitted] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [showWithdrawConfirm, setShowWithdrawConfirm] = useState(false);

  const atLeagueCap = useAtLeagueCap();

  if (isLoading) {
    return (
      <AuthCard title="Opening your invite">
        <Spinner className="w-6 h-6 text-green-800" />
      </AuthCard>
    );
  }

  if (!preview && (error as { response?: { status?: number } } | null)?.response?.status !== 404) {
    return (
      <AuthCard tone="redo" title="We couldn't load your invite" intro="Check your connection and try again.">
        <button onClick={() => refetch()} className={`${BUTTON} w-full`}>
          Try again
        </button>
      </AuthCard>
    );
  }

  if (!preview) {
    return (
      <AuthCard tone="redo" title="This invite link doesn't work" intro="Check that you have the whole link, or ask your league manager for it again.">
        <Link to="/leagues" className={`${BUTTON} w-full`}>
          Go to My Leagues
        </Link>
      </AuthCard>
    );
  }

  // League is not accepting new requests and the user has no existing relationship.
  // Users who already have a pending request can still see their status + withdraw.
  if (!preview.accepting_requests && preview.user_status === null) {
    return (
      <AuthCard tone="redo" title={`${preview.name} isn't taking new members`} intro="Ask the league manager if you think you should be in.">
        <Link to="/leagues" className={`${BUTTON} w-full`}>
          Go to My Leagues
        </Link>
      </AuthCard>
    );
  }

  if (preview.finished_season && preview.user_status === null) {
    return (
      <AuthCard tone="redo" title={`${preview.name} is between seasons`} intro={`The ${preview.finished_season} season is over. This link will work again once the manager starts the next one.`}>
        <Link to="/leagues" className={`${BUTTON} w-full`}>
          Go to My Leagues
        </Link>
      </AuthCard>
    );
  }

  // League cap reached and user has no existing relationship — block the request.
  if (atLeagueCap && preview.user_status === null) {
    return (
      <AuthCard
        tone="redo"
        title="You're already in 5 leagues"
        intro="That includes requests you're waiting on. Leave a league or withdraw a request to join this one."
      >
        <Link to="/leagues" className={`${BUTTON} w-full`}>
          Go to My Leagues
        </Link>
      </AuthCard>
    );
  }

  // Already an approved member — show a message instead of silently redirecting.
  if (preview.user_status === "approved") {
    return (
      <AuthCard title={`You're already in ${preview.name}`}>
        <Link to={`/leagues/${preview.league_id}`} className={`${BUTTON} w-full`}>
          Go to league
        </Link>
      </AuthCard>
    );
  }

  const isPending = preview.user_status === "pending" || submitted;

  async function handleConfirm() {
    setJoinError("");
    try {
      const membership = await joinByCode.mutateAsync(inviteCode);
      if (membership.status === "approved") {
        navigate(`/leagues/${membership.league_id}`);
      } else {
        setSubmitted(true);
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setJoinError(msg ?? "That didn't go through. Try again.");
    }
  }

  async function handleWithdraw() {
    try {
      await cancelRequest.mutateAsync(String(preview!.league_id));
      navigate("/leagues");
    } catch {
      // Error is displayed inline via cancelRequest.isError
    }
  }

  if (isPending) {
    return (
      <AuthCard
        title="Request sent"
        intro={
          <span role="status" className="break-words">
            {preview.name} will appear in My Leagues once the manager accepts you.
          </span>
        }
      >
        {showWithdrawConfirm ? (
          <div className="space-y-3">
            <p className="text-sm text-gray-900">Withdraw your request? You can ask to join again later.</p>
            {cancelRequest.isError && <AuthError>Your request wasn't withdrawn. Try again.</AuthError>}
            <div className="grid grid-cols-2 gap-3">
              <button autoFocus onClick={() => setShowWithdrawConfirm(false)} className={BUTTON_SECONDARY}>
                Keep request
              </button>
              <button onClick={handleWithdraw} disabled={cancelRequest.isPending} className={BUTTON_DANGER}>
                {cancelRequest.isPending ? "Withdrawing…" : "Withdraw"}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <Link to="/leagues" className={`${BUTTON} w-full`}>
              Go to My Leagues
            </Link>
            <button onClick={() => setShowWithdrawConfirm(true)} className={`${TEXT_LINK} mt-2 -mb-3`}>
              Withdraw request
            </button>
          </div>
        )}
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={
        <>
          <span className="block text-base font-medium">Join</span> {preview.name}
        </>
      }
      intro={
        <span role="status">
          {preview.member_count} member{preview.member_count !== 1 ? "s" : ""}.{" "}
          {preview.auto_accept_requests ? "You'll be in right away." : "The manager approves each request."}
        </span>
      }
    >
      <p className="text-sm text-gray-600">
        Pick one golfer each week. The prize money they win is added to your score. It's free to play.
      </p>
      {joinError && <AuthError>{joinError}</AuthError>}
      <div className="space-y-3">
        <button onClick={handleConfirm} disabled={joinByCode.isPending} className={`${BUTTON} w-full`}>
          {preview.auto_accept_requests
            ? joinByCode.isPending ? "Joining…" : "Join league"
            : joinByCode.isPending ? "Sending…" : "Ask to join"}
        </button>
        <Link to="/leagues" className={`${BUTTON_SECONDARY} w-full`}>
          Not now
        </Link>
      </div>
      {user && <p className="text-sm text-gray-600 break-words">You're signed in as {user.display_name}.</p>}
    </AuthCard>
  );
}
