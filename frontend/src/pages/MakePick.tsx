/**
 * MakePick — pick a golfer for the next scheduled tournament.
 */

import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { Board } from "../components/Board";
import { LoadError } from "../components/LoadError";
import { TournamentFacts } from "../components/TournamentFacts";
import { fmtTeeDay } from "../components/leaderboard/scores";
import { PickForm } from "../components/PickForm";
import { GolferAvatar } from "../components/GolferAvatar";
import { PlanRequired } from "../components/PlanRequired";
import { PlayoffPreferenceEditor } from "../components/PlayoffPreferenceEditor";
import type { GolferInField, LeagueTournamentOut } from "../api/endpoints";
import { useLeague, useLeagueTournaments, useLeaguePurchase } from "../hooks/useLeague";
import { useMyPicks, useSubmitPick, useTournamentField, useChangePick, useAllGolfers, useTournaments } from "../hooks/usePick";
import { useMyPlayoffPod, useMyPreferences, usePlayoffMatch } from "../hooks/usePlayoff";
import { formatPoints, theTournament } from "../utils";
import { MakePickSkeleton } from "../components/Skeleton";
import { BUTTON, BUTTON_SECONDARY, CARD, FOCUS, FOCUS_ON_GREEN, PAGE_TITLE, STATUS, TEXT_LINK } from "../styles";

const NOTE = "text-sm text-gray-900 bg-stone-100 rounded-lg px-4 py-3";

/** Everything this page says when there is nothing to pick. `children` replaces the default button. */
function Message({ tone, label, title, tournament, text, photo, leagueId, children }: {
  tone: keyof typeof STATUS;
  label?: string;
  title: string;
  tournament: LeagueTournamentOut;
  text: string;
  photo?: ReactNode;
  leagueId: string;
  children?: ReactNode;
}) {
  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <Board tone={tone} photo={photo} tournament={<TournamentFacts tournament={tournament} />}>
        {label && <p className="mb-1 font-semibold">{label}</p>}
        <h1 className="text-2xl sm:text-3xl font-bold leading-tight">{title}</h1>
        <p className="mt-2">{text}</p>
      </Board>
      <div className="flex flex-wrap gap-3">
        {children}
        <Link to={`/leagues/${leagueId}`} className={children ? BUTTON_SECONDARY : BUTTON}>Back to dashboard</Link>
      </div>
    </div>
  );
}

export function MakePick() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Make your pick — League Caddie";
  }, []);
  const [confirmed, setConfirmed] = useState<GolferInField | null>(null);
  const [confirmedPlayoff, setConfirmedPlayoff] = useState(false);

  const leagueQuery = useLeague(leagueId!);
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");

  const tournamentsQuery = useLeagueTournaments(leagueId!);
  const scheduledQuery = useTournaments("scheduled");
  const inProgressQuery = useTournaments("in_progress");
  const picksQuery = useMyPicks(leagueId!);
  const leagueTournaments = tournamentsQuery.data;
  const globalScheduled = scheduledQuery.data;
  const globalInProgress = inProgressQuery.data;
  const myPicks = picksQuery.data;
  const submitPick = useSubmitPick(leagueId!);
  const changePick = useChangePick(leagueId!);

  // Target the earliest actionable tournament: prefer in_progress over scheduled.
  // If a tournament is currently in progress, it must complete before the member
  // can pick for the next scheduled tournament (rules: previous tournament must
  // complete first). In_progress tournaments are still pickable if the chosen
  // golfer hasn't teed off yet (the backend enforces the tee_time check).
  const tournament = leagueTournaments
    ?.filter((t) => t.status === "scheduled" || t.status === "in_progress")
    .sort((a, b) => {
      // In_progress before scheduled: current week takes priority over upcoming.
      // Within the same status, sort by start_date ascending.
      if (a.status !== b.status) {
        return a.status === "in_progress" ? -1 : 1;
      }
      return a.start_date.localeCompare(b.start_date);
    })[0];

  // Globally-next PGA Tour tournament — earliest scheduled tournament worldwide.
  // The pick window only opens when the league's pick target IS this tournament.
  // A league may skip PGA events; picks are blocked until those pass naturally.
  const globallyNextTournament = globalScheduled
    ?.slice()
    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0] ?? null;

  // Only a prior-week in-progress tournament blocks the pick window.
  const hasBlockingInProgress = (globalInProgress ?? []).some(
    (t) => tournament?.start_date !== undefined && t.start_date < tournament.start_date
  );

  // The tournament picks are waiting on: the last unfinished one before the target.
  const precedingTournament = [...(globalInProgress ?? []), ...(globalScheduled ?? [])]
    .filter((t) => tournament !== undefined && t.start_date < tournament.start_date)
    .sort((a, b) => b.start_date.localeCompare(a.start_date))[0];

  // True when the league pick target aligns with the global PGA schedule.
  // Only relevant for scheduled tournaments — in_progress is always current.
  const pickTargetIsGloballyNext =
    !tournament ||
    tournament.status === "in_progress" ||
    (!hasBlockingInProgress && globallyNextTournament !== null && tournament.start_date === globallyNextTournament.start_date);

  const { data: myPod, isLoading: podLoading } = useMyPlayoffPod(leagueId!);
  const match = usePlayoffMatch(leagueId!);
  const podIdForPrefs = myPod?.is_in_playoffs ? (myPod.active_pod_id ?? null) : null;
  const { data: myPreferences = [] } = useMyPreferences(leagueId!, podIdForPrefs);

  const fieldQuery = useTournamentField(tournament?.id);
  const golfersQuery = useAllGolfers();
  const field = fieldQuery.data;
  const allGolfers = golfersQuery.data;

  const existingPick = myPicks?.find((p) => p.tournament_id === tournament?.id);

  // When the tournament is scheduled but no field entries exist yet, fall back to
  // all known golfers so users can pick early. The backend allows this pre-field pick.
  const fieldNotReleased =
    tournament?.status === "scheduled" && Array.isArray(field) && field.length === 0;
  // allGolfers (Golfer[]) lacks tee_time, but the pre-field path only activates
  // when status === "scheduled", so the teedOffGolferIds logic below never fires
  // for it. The cast is safe.
  const effectiveField: GolferInField[] = fieldNotReleased
    ? ((allGolfers ?? []) as GolferInField[])
    : (field ?? []);

  // Where each golfer was already used this season
  const usedAt = new Map(myPicks?.map((p) => [p.golfer_id, theTournament(p.tournament.name)]) ?? []);

  // Identify golfers whose Round 1 tee time has already passed.
  // These golfers are filtered out of the list entirely — the user should only
  // see golfers they can actually pick.
  const now = new Date();
  const teedOffGolferIds = new Set(
    (tournament?.status === "in_progress" || tournament?.status === "scheduled")
      ? effectiveField
          .filter((g) => g.tee_time != null && new Date(g.tee_time) <= now)
          .map((g) => g.id)
      : []
  );
  const hasTeedOffGolfers = teedOffGolferIds.size > 0;

  // Purchase gate
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} />;
  }

  function failed(what: string, queries: { isLoadingError: boolean; refetch: () => unknown }[]) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <h1 className={PAGE_TITLE}>Make your pick</h1>
        <LoadError what={what} onRetry={() => queries.forEach((q) => { if (q.isLoadingError) q.refetch(); })} />
      </div>
    );
  }

  // Picks too: without them the form can't tell a new pick from a change, or show used golfers.
  const needed = [leagueQuery, tournamentsQuery, scheduledQuery, inProgressQuery, picksQuery];
  if (needed.some((q) => q.isLoadingError)) return failed("this week’s tournament", needed);
  if (podLoading || needed.some((q) => q.isLoading)) return <MakePickSkeleton />;

  async function handleSubmit(golferId: string) {
    setError("");
    try {
      if (existingPick) {
        await changePick.mutateAsync({ pickId: existingPick.id, golfer_id: golferId });
      } else {
        await submitPick.mutateAsync({ tournament_id: tournament!.id, golfer_id: golferId });
      }
      setConfirmed(effectiveField.find((g) => g.id === golferId) ?? null);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(msg ?? "Your pick wasn’t saved. Try again.");
    }
  }

  if (!tournament) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <h1 className={PAGE_TITLE}>No tournaments to pick for</h1>
        <div className={`${CARD} space-y-5`}>
          <p className="text-gray-700">Nothing is coming up on your league’s schedule.</p>
          <Link to={`/leagues/${leagueId}`} className={BUTTON}>Back to dashboard</Link>
        </div>
      </div>
    );
  }

  const name = theTournament(tournament.name);
  const message = { leagueId: leagueId!, tournament };
  const penalty = -(leagueQuery.data?.no_pick_penalty ?? 0); // stored negative

  if (confirmed) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="overflow-hidden rounded-xl bg-white shadow-lg">
          <div className={`flex items-center gap-4 p-5 sm:px-6 ${STATUS.golfer.panel}`}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Pick saved for {name}</p>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold leading-tight">{confirmed.name}</h1>
            </div>
            <GolferAvatar pgaTourId={confirmed.pga_tour_id} name={confirmed.name} className="size-24 sm:size-28" />
          </div>
          <div className="p-5 sm:p-6">
            <p className="text-gray-700">
              {confirmed.tee_time
                ? `You can change it until ${confirmed.name} tees off, ${fmtTeeDay(confirmed.tee_time)}.`
                : `You can change it until ${confirmed.name} tees off.`}{" "}
              After that, you can’t pick them again this season.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to={`/leagues/${leagueId}/picks`} className={BUTTON}>See my picks</Link>
              <Link to={`/leagues/${leagueId}`} className={BUTTON_SECONDARY}>Back to dashboard</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const bracketButton = (
    <Link to={`/leagues/${leagueId}/standings?view=bracket`} className={BUTTON}>See bracket</Link>
  );

  if (confirmedPlayoff) {
    return (
      <Message
        {...message}
        tone="golfer"
        label={match}
        title="Rankings saved"
        text="You’ll get your golfers when the tournament starts. You can change your rankings until then."
      >
        {bracketButton}
      </Message>
    );
  }

  // Playoff scoring pending: bracket can't be seeded yet
  if (myPod?.playoff_scoring_pending) {
    return (
      <Message
        {...message}
        tone="soon"
        title="Playoffs are next"
        text={`The bracket is set once the prize money from ${
          myPod.scoring_pending_tournament_name ? theTournament(myPod.scoring_pending_tournament_name) : "the last tournament"
        } is official. Then you can rank your golfers.`}
      />
    );
  }

  // Playoff week: show playoff preference UI instead of regular pick
  if (myPod?.is_playoff_week) {
    const podId = myPod.active_pod_id;
    const tournamentId = myPod.tournament_id;

    if (!myPod.is_in_playoffs) {
      return (
        <Message
          {...message}
          tone="soon"
          label={match}
          title="You’re not in this round"
          text="There’s nothing for you to pick this week."
        />
      );
    }

    if (myPod.round_status === "locked") {
      return (
        <Message
          {...message}
          tone={myPod.has_submitted ? "golfer" : "missed"}
          label={match}
          title={myPod.has_submitted ? "Your rankings are locked" : "You didn’t rank any golfers"}
          text={myPod.has_submitted
            ? "The tournament has started. You can see your golfers in the bracket."
            : `The tournament has started, so rankings are closed.${penalty ? ` Each pick left empty costs ${formatPoints(penalty, false)}.` : ""}`}
        >
          {bracketButton}
        </Message>
      );
    }

    // round_status === "drafting" or "pending" — members can submit preferences
    if ((myPod.round_status === "drafting" || myPod.round_status === "pending") && podId && tournamentId) {
      return (
        <div className="max-w-2xl mx-auto space-y-6">
          <h1 className={PAGE_TITLE}>Rank your golfers</h1>
          <Board
            tournament={
              <TournamentFacts tournament={tournament} extra="Playoff">
                {match && <p className="mt-3">{match}</p>}
              </TournamentFacts>
            }
          />

          <PlayoffPreferenceEditor
            leagueId={leagueId!}
            podId={podId}
            tournamentId={tournamentId}
            currentPreferences={myPreferences}
            picksPerRound={myPod.picks_per_round ?? undefined}
            requiredCount={myPod.required_preference_count ?? undefined}
            deadline={myPod.deadline ?? undefined}
            isTeamEvent={tournament.is_team_event}
            onSaveSuccess={() => setConfirmedPlayoff(true)}
          />

          <div className="flex items-center gap-6">
            <Link to={`/leagues/${leagueId}/standings?view=bracket`} className={TEXT_LINK}>See bracket</Link>
            <Link to={`/leagues/${leagueId}`} className={TEXT_LINK}>Back to dashboard</Link>
          </div>
        </div>
      );
    }
  }

  // League has a pick target but it doesn't match the globally-next PGA tournament.
  // A skipped PGA event is still upcoming — picks must wait.
  if (!pickTargetIsGloballyNext) {
    return (
      <Message
        {...message}
        tone="soon"
        title="Picks aren’t open yet"
        text={precedingTournament
          ? `They open once ${theTournament(precedingTournament.name)} finishes and its prize money is official.`
          : "Check back soon."}
      />
    );
  }

  // Pick is locked when:
  // 1. The user's golfer has teed off (is_locked = true), OR
  // 2. All R1 tee times have passed and the user has no pick (window permanently closed)
  const tournamentPath = `/leagues/${leagueId}/tournaments/${tournament.id}`;
  const leaderboardButton = <Link to={tournamentPath} className={BUTTON}>See leaderboard</Link>;

  if (existingPick?.is_locked) {
    const { golfer } = existingPick;
    return (
      <Message
        {...message}
        tone="golfer"
        label="Your pick is locked"
        title={golfer.name}
        photo={<GolferAvatar pgaTourId={golfer.pga_tour_id} name={golfer.name} className="size-28" />}
        text="Teed off. No more changes this week."
      >
        {leaderboardButton}
      </Message>
    );
  }

  if (tournament.all_r1_teed_off && !existingPick) {
    return (
      <Message
        {...message}
        tone="missed"
        label="Picks are closed"
        title="You missed this one"
        text={`Every golfer has teed off. ${penalty ? `No pick costs you ${formatPoints(penalty, false)} once the prize money is official.` : "No points this week."}`}
      >
        {leaderboardButton}
      </Message>
    );
  }

  if (fieldQuery.isLoadingError || (fieldNotReleased && golfersQuery.isLoadingError)) {
    return failed("the golfers", [fieldQuery, golfersQuery]);
  }

  // Still loading: field query hasn't resolved yet, or pre-field golfers haven't loaded.
  if (field === undefined || (fieldNotReleased && allGolfers === undefined)) {
    return <MakePickSkeleton />;
  }

  // Tee times are available when the field is released and at least one entry has a tee_time set.
  const hasTeetimes = !fieldNotReleased && (field ?? []).some((g) => g.tee_time != null);

  // Once a tournament has started, the backend refuses picks without tee times.
  if (effectiveField.length === 0 || (tournament.status === "in_progress" && !hasTeetimes)) {
    return (
      <Message
        {...message}
        tone="soon"
        title="Tee times aren’t in yet"
        text="You can pick once they arrive. Check back soon."
      />
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className={PAGE_TITLE}>{existingPick ? "Change your pick" : "Make your pick"}</h1>

      <Board
        tournament={
          <TournamentFacts tournament={tournament}>
            {hasTeetimes && (
              <Link to={tournamentPath} className={`self-start mt-2 inline-flex items-center min-h-11 font-medium underline underline-offset-4 rounded-lg ${FOCUS_ON_GREEN}`}>
                See tee times
              </Link>
            )}
          </TournamentFacts>
        }
      />

      <div className="space-y-3">
        {existingPick && (
          <p className="text-gray-900">
            Your pick is <span className="font-semibold">{existingPick.golfer.name}</span>. Choose another golfer to change it.
          </p>
        )}
        <p className="text-sm text-gray-600">
          You can use each golfer once a season. You can change your pick until they tee off.
        </p>
        {tournament.is_team_event && (
          <p className="text-sm text-gray-600">
            This is a two-person team event. Pick one golfer and you score the team’s full prize money. You can still pick
            their partner in another week.{" "}
            <Link to={`/leagues/${leagueId}/rules`} className={`font-medium text-green-800 underline underline-offset-4 rounded-lg ${FOCUS}`}>
              League Rules
            </Link>
          </p>
        )}
        {fieldNotReleased && (
          <p className={NOTE}>
            <span className="font-bold">The field isn’t out yet.</span> If your golfer doesn’t play, you score 0 and can’t use them again this season.
          </p>
        )}
        {(tournament.status === "in_progress" || hasTeedOffGolfers) && (
          <p className={NOTE}><span className="font-bold">The tournament has started.</span> You can still pick anyone who hasn’t teed off.</p>
        )}
      </div>

      <PickForm
        field={effectiveField.filter((g) => !teedOffGolferIds.has(g.id) || g.id === existingPick?.golfer_id)}
        usedAt={usedAt}
        existingPick={existingPick}
        onSubmit={handleSubmit}
        submitting={submitPick.isPending || changePick.isPending}
        error={error}
      />
    </div>
  );
}
