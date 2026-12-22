/**
 * MakePick — pick a golfer for the next scheduled tournament.
 */

import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { PickForm } from "../components/PickForm";
import { GolferAvatar } from "../components/GolferAvatar";
import { PlanRequired } from "../components/PlanRequired";
import { PlayoffPreferenceEditor } from "../components/PlayoffPreferenceEditor";
import type { GolferInField, LeagueTournamentOut } from "../api/endpoints";
import { useLeagueTournaments, useLeagueMembers, useLeaguePurchase } from "../hooks/useLeague";
import { useMyPicks, useSubmitPick, useTournamentField, useChangePick, useAllGolfers, useTournaments } from "../hooks/usePick";
import { useAuthStore } from "../store/authStore";
import { useMyPlayoffPod, useMyPreferences } from "../hooks/usePlayoff";
import { fmtTournamentName, formatDate, formatPurse } from "../utils";
import { MakePickSkeleton } from "../components/Skeleton";
import { BUTTON, BUTTON_SECONDARY, CARD, FOCUS, PAGE_TITLE, TEXT_LINK } from "../styles";

const BOARD = "block bg-green-900 text-white rounded-xl px-5 sm:px-6 py-4";
const NOTE = "text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-4 py-3";

/** Everything this page says when there is nothing to pick. `children` replaces the default button. */
function Message({ title, tournamentName, text, leagueId, children }: {
  title: string;
  tournamentName?: string;
  text: string;
  leagueId: string;
  children?: ReactNode;
}) {
  return (
    <div className={`${CARD} max-w-lg mx-auto space-y-5`}>
      <div className="space-y-2">
        <h1 className={PAGE_TITLE}>{title}</h1>
        {tournamentName && (
          <p className="font-medium text-gray-900 first-letter:uppercase">{fmtTournamentName(tournamentName)}</p>
        )}
        <p className="text-sm text-gray-600">{text}</p>
      </div>
      <div className="flex flex-wrap gap-3">
        {children}
        <Link to={`/leagues/${leagueId}`} className={children ? BUTTON_SECONDARY : BUTTON}>Back to dashboard</Link>
      </div>
    </div>
  );
}

function TournamentFacts({ tournament, playoffRound }: { tournament: LeagueTournamentOut; playoffRound?: number | null }) {
  const purse = formatPurse(tournament.purse_usd);
  const multiplier = tournament.effective_multiplier;
  return (
    <>
      <p className="text-lg font-semibold leading-snug first-letter:uppercase">{fmtTournamentName(tournament.name)}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-green-100 tabular-nums">
        <span>{formatDate(tournament.start_date)}–{formatDate(tournament.end_date)}</span>
        {purse && <span>{purse} purse</span>}
        {multiplier > 1 && (
          <span className={multiplier >= 2 ? "font-semibold text-amber-300" : ""}>{multiplier}× points</span>
        )}
        {playoffRound != null && <span>Playoff round {playoffRound}</span>}
      </div>
    </>
  );
}

export function MakePick() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "Make Pick — League Caddie";
  }, []);
  const [confirmed, setConfirmed] = useState<{ golferName: string; pgaTourId: string } | null>(null);
  const [confirmedPlayoff, setConfirmedPlayoff] = useState(false);

  const currentUserId = useAuthStore((s) => s.user?.id);
  const { data: members } = useLeagueMembers(leagueId!);
  const isManager = members?.some((m) => m.user_id === currentUserId && m.role === "manager") ?? false;
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");

  const { data: leagueTournaments, isLoading: tournamentsLoading } = useLeagueTournaments(leagueId!);
  const { data: globalScheduled } = useTournaments("scheduled");
  const { data: globalInProgress } = useTournaments("in_progress");
  const { data: myPicks, isLoading: picksLoading } = useMyPicks(leagueId!);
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

  const { data: myPod } = useMyPlayoffPod(leagueId!);
  const podIdForPrefs = myPod?.is_in_playoffs ? (myPod.active_pod_id ?? null) : null;
  const { data: myPreferences = [] } = useMyPreferences(leagueId!, podIdForPrefs);

  const { data: field, isError: fieldError } = useTournamentField(tournament?.id);
  const { data: allGolfers, isError: golfersError } = useAllGolfers();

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

  // Set of golfer IDs already used this season (for the "Used" greyed-out display).
  const usedGolferIds = new Set(myPicks?.map((p) => p.golfer_id) ?? []);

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

  // Show skeleton while core data loads
  // Picks too: without them the form can't tell a new pick from a change, or show used golfers.
  if (tournamentsLoading || picksLoading) {
    return <MakePickSkeleton />;
  }

  // Purchase gate
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} isManager={isManager} />;
  }

  async function handleSubmit(golferId: string) {
    setError("");
    try {
      if (existingPick) {
        await changePick.mutateAsync({ pickId: existingPick.id, golfer_id: golferId });
      } else {
        await submitPick.mutateAsync({ tournament_id: tournament!.id, golfer_id: golferId });
      }
      const golfer = effectiveField.find((g) => g.id === golferId);
      setConfirmed({ golferName: golfer?.name ?? "your golfer", pgaTourId: golfer?.pga_tour_id ?? "" });
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setError(msg ?? "Your pick wasn’t saved. Try again.");
    }
  }

  if (confirmed) {
    return (
      <div className="max-w-lg mx-auto space-y-5">
        <div className="bg-green-900 text-white rounded-xl px-5 sm:px-6 py-6 sm:py-8 flex items-center gap-4">
          <GolferAvatar
            pgaTourId={confirmed.pgaTourId}
            name={confirmed.golferName}
            className="w-20 h-20 ring-1 ring-white/40"
          />
          <div className="min-w-0">
            <p className="text-sm text-green-100">
              Your pick{tournament && ` for ${fmtTournamentName(tournament.name)}`}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-semibold leading-tight">{confirmed.golferName}</h1>
          </div>
        </div>
        <p className="text-gray-700">You can change it until they tee off.</p>
        <div className="flex flex-wrap gap-3">
          <Link to={`/leagues/${leagueId}/picks`} className={BUTTON}>See my picks</Link>
          <Link to={`/leagues/${leagueId}`} className={BUTTON_SECONDARY}>Back to dashboard</Link>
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
        leagueId={leagueId!}
        title="Rankings saved"
        tournamentName={tournament?.name}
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
        leagueId={leagueId!}
        title="Picks aren’t open yet"
        tournamentName={tournament?.name}
        text={`Waiting for official prize money from ${
          myPod.scoring_pending_tournament_name ? fmtTournamentName(myPod.scoring_pending_tournament_name) : "the last tournament"
        }. The playoff bracket is set after that, and then picks open.`}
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
          leagueId={leagueId!}
          title="No pick for you this week"
          tournamentName={tournament?.name}
          text="This tournament is a playoff round, and you’re not in it."
        />
      );
    }

    if (myPod.round_status === "locked") {
      return (
        <Message
          leagueId={leagueId!}
          title={myPod.has_submitted ? "Your rankings are locked" : "Rankings are closed"}
          tournamentName={tournament?.name}
          text={myPod.has_submitted
            ? "The tournament has started. You can see your golfers in the bracket."
            : "The tournament has started and you didn’t rank any golfers. Each pick left empty costs the no-pick penalty."}
        >
          {bracketButton}
        </Message>
      );
    }

    // round_status === "drafting" or "pending" — members can submit preferences
    if ((myPod.round_status === "drafting" || myPod.round_status === "pending") && podId && tournamentId) {
      return (
        <div className="max-w-lg mx-auto space-y-6">
          <h1 className={PAGE_TITLE}>Rank your golfers</h1>
          {tournament && (
            <div className={BOARD}>
              <TournamentFacts tournament={tournament} playoffRound={myPod.active_round_number} />
            </div>
          )}

          <PlayoffPreferenceEditor
            leagueId={leagueId!}
            podId={podId}
            tournamentId={tournamentId}
            currentPreferences={myPreferences}
            picksPerRound={myPod.picks_per_round ?? undefined}
            requiredCount={myPod.required_preference_count ?? undefined}
            deadline={myPod.deadline ?? undefined}
            isTeamEvent={tournament?.is_team_event ?? false}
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
  // A skipped PGA event is still upcoming — picks must wait. Guard against the
  // loading state (globalScheduled undefined) to avoid a flash of this screen.
  if (tournament && tournament.status === "scheduled" && !pickTargetIsGloballyNext && globalScheduled !== undefined) {
    return (
      <Message
        leagueId={leagueId!}
        title="Picks aren’t open yet"
        tournamentName={tournament.name}
        text={precedingTournament
          ? `They open once ${fmtTournamentName(precedingTournament.name)} finishes and its prize money is official.`
          : "Check back soon."}
      />
    );
  }

  if (!tournament) {
    return (
      <Message
        leagueId={leagueId!}
        title="No tournaments to pick for"
        text="Nothing is coming up on your league’s schedule."
      />
    );
  }

  // Pick is locked when:
  // 1. The user's golfer has teed off (is_locked = true), OR
  // 2. All R1 tee times have passed and the user has no pick (window permanently closed)
  const pickLocked = existingPick?.is_locked || (tournament.all_r1_teed_off && !existingPick);

  if (pickLocked) {
    return (
      <Message
        leagueId={leagueId!}
        title={existingPick ? "Your pick is locked" : "Picks are closed"}
        tournamentName={tournament.name}
        text={existingPick
          ? `${existingPick.golfer.name} has teed off.`
          : "Every golfer has teed off and you didn’t make a pick. The no-pick penalty applies when the tournament is final."}
      />
    );
  }

  // Error: field or golfer query failed.
  if (fieldError || golfersError) {
    return (
      <Message
        leagueId={leagueId!}
        title="We couldn’t load the golfers"
        tournamentName={tournament.name}
        text="Refresh the page to try again."
      />
    );
  }

  // Still loading: field query hasn't resolved yet, or pre-field golfers haven't loaded.
  if (field === undefined || (fieldNotReleased && allGolfers === undefined)) {
    return <MakePickSkeleton />;
  }

  // Tee times are available when the field is released and at least one entry has a tee_time set.
  const hasTeetimes = !fieldNotReleased && (field ?? []).some((g) => g.tee_time != null);
  const tournamentDetailPath = `/leagues/${leagueId}/tournaments/${tournament.id}`;

  // IN_PROGRESS with no field entries — can't pick without tee time data.
  if (effectiveField.length === 0) {
    return (
      <Message
        leagueId={leagueId!}
        title="Picks aren’t open yet"
        tournamentName={tournament.name}
        text="The list of golfers isn’t out yet. Check back soon."
      />
    );
  }

  return (
    <div className="max-w-lg mx-auto space-y-6">
      <h1 className={PAGE_TITLE}>{existingPick ? "Change your pick" : "Make your pick"}</h1>

      {/* Links to the tee times once they are out */}
      {hasTeetimes ? (
        <Link to={tournamentDetailPath} className={`${BOARD} hover:bg-green-800 transition-colors ${FOCUS}`}>
          <TournamentFacts tournament={tournament} />
          <p className="mt-2 text-sm font-medium underline underline-offset-4">See tee times</p>
        </Link>
      ) : (
        <div className={BOARD}>
          <TournamentFacts tournament={tournament} />
        </div>
      )}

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
              League rules
            </Link>
          </p>
        )}
        {fieldNotReleased && (
          <p className={NOTE}>
            The field isn’t out yet. If your golfer doesn’t play, you score 0 and can’t use them again this season.
          </p>
        )}
        {(tournament.status === "in_progress" || hasTeedOffGolfers) && (
          <p className={NOTE}>The tournament has started. You can still pick anyone who hasn’t teed off.</p>
        )}
      </div>

      <PickForm
        field={effectiveField.filter((g) => !teedOffGolferIds.has(g.id) || g.id === existingPick?.golfer_id)}
        usedGolferIds={usedGolferIds}
        teedOffGolferIds={teedOffGolferIds}
        existingPick={existingPick}
        onSubmit={handleSubmit}
        submitting={submitPick.isPending || changePick.isPending}
        error={error}
      />
    </div>
  );
}
