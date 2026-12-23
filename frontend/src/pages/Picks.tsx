/**
 * Picks — season history of picks and points earned, viewable for any league member.
 */

import { useState, useEffect, useMemo } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMyPicks, useAllPicks, useStandings, useTournaments, useTournamentField } from "../hooks/usePick";
import { useLeague, useLeagueTournaments, useLeaguePurchase, useRoster, useSeason } from "../hooks/useLeague";
import { useAuthStore } from "../store/authStore";
import { useMyPlayoffPicks, useBracket, useMyPlayoffPod } from "../hooks/usePlayoff";
import { PlanRequired } from "../components/PlanRequired";
import { LoadError } from "../components/LoadError";
import { MyPicksSkeleton, SkeletonBlock } from "../components/Skeleton";
import { MemberDropdown } from "../components/picks/MemberDropdown";
import { SeasonTotalCard, type Week } from "../components/picks/SeasonTotalCard";
import { PicksTable } from "../components/picks/PicksTable";
import type { OtherPlayoffEntry } from "../components/picks/PicksTable";
import type { StandingsRow } from "../api/endpoints";
import { BUTTON, PAGE_TITLE } from "../styles";
import { fmtTournamentName, formatOrdinal, formatPoints, pickFinish, tournamentNote } from "../utils";

/** "36th of 192, $36,251 behind 35th". Ties show only the place. */
function placeLine(rows: StandingsRow[], userId: string | null): string | null {
  const i = rows.findIndex((r) => r.user_id === userId);
  if (i < 0) return null;
  const me = rows[i];
  if (me.is_tied) return `Tied for ${formatOrdinal(me.rank)} of ${rows.length}`;
  const place = `${formatOrdinal(me.rank)} of ${rows.length}`;
  const other = rows[i === 0 ? 1 : i - 1];
  if (!other) return place;
  const gap = formatPoints(Math.abs(Math.round(other.total_points - me.total_points)), false);
  return `${place}, ${gap} ${i === 0 ? "ahead of" : "behind"} ${formatOrdinal(other.rank)}`;
}

export function Picks() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const [searchParams] = useSearchParams();
  const currentUser = useAuthStore((s) => s.user);
  const season = useSeason();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(
    () => searchParams.get("member")
  );

  useEffect(() => {
    document.title = "Picks — League Caddie";
  }, []);

  const { data: members = [] } = useRoster(leagueId!);
  const tournamentsQuery = useLeagueTournaments(leagueId!);
  const leagueQuery = useLeague(leagueId!);
  const myPicksQuery = useMyPicks(leagueId!);
  const leagueTournaments = tournamentsQuery.data;
  const league = leagueQuery.data;
  const myPicksData = myPicksQuery.data;
  const { data: standings } = useStandings(leagueId!);
  const { data: myPlayoffPicks } = useMyPlayoffPicks(leagueId!);
  const { data: myPod } = useMyPlayoffPod(leagueId!);
  const { data: bracket } = useBracket(leagueId!);
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");

  // Default to the current user; allow switching via dropdown.
  // Someone who joined later has no picks in a past season, so it opens on the winner.
  const playedIt = !season || members.some((m) => m.user_id === currentUser?.id);
  const viewingUserId = selectedUserId ?? (playedIt ? currentUser?.id : standings?.rows[0]?.user_id) ?? null;
  const isViewingSelf = viewingUserId === (currentUser?.id ?? null);

  // When viewing another member, fetch only their picks server-side.
  // Skipped entirely when viewing self (myPicksData is used instead).
  const allPicksQuery = useAllPicks(
    leagueId!,
    isViewingSelf ? undefined : (viewingUserId ?? undefined),
    !isViewingSelf,  // enabled — only fetch when viewing another member
  );

  // Current user always uses myPicksData (includes in-progress tournament picks).
  // Other members use allPicks — already filtered by user_id on the server.
  const picks = isViewingSelf
    ? myPicksData ?? null
    : allPicksQuery.data ?? null;

  const { data: globalScheduled } = useTournaments("scheduled");
  const { data: globalInProgress } = useTournaments("in_progress");

  const liveTournament = leagueTournaments?.find((t) => t.status === "in_progress");
  const hasLiveTournament = !!liveTournament;

  // Only show the next upcoming tournament if there is no live one.
  const nextTournament = hasLiveTournament
    ? undefined
    : leagueTournaments
        ?.filter((t) => t.status === "scheduled")
        .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];

  // Fetch the field for the next scheduled tournament to know if tee times are available.
  // React Query caches this; it's the same data MakePick already fetches.
  const { data: nextField } = useTournamentField(nextTournament?.id);
  const hasTeeTimesForNext = Array.isArray(nextField) && nextField.length > 0 && nextField.some((g) => g.tee_time != null);

  // hasPickForNext always reflects the current user — used for the Make Pick button label.
  const hasPickForNext = nextTournament
    ? myPicksData?.some((p) => p.tournament_id === nextTournament.id)
    : false;

  // Live tournament pick for current user — used to determine if pick button should show.
  const myLivePick = liveTournament
    ? myPicksData?.find((p) => p.tournament_id === liveTournament.id)
    : undefined;

  // The pick window for a scheduled tournament only opens when the league's next
  // tournament is the globally-next PGA Tour event. A league may skip PGA events;
  // the button stays hidden until those skipped events complete and earnings publish.
  const globallyNextStartDate = globalScheduled
    ?.slice()
    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0]?.start_date ?? null;
  // Only a prior-week in-progress tournament blocks the pick window.
  const hasBlockingInProgress = (globalInProgress ?? []).some(
    (t) => nextTournament?.start_date !== undefined && t.start_date < nextTournament.start_date
  );
  const nextTournamentIsGloballyNext =
    !hasBlockingInProgress && !!nextTournament && !!globallyNextStartDate && nextTournament.start_date === globallyNextStartDate;

  // Hide the pick button when the live tournament's pick is locked (golfer has teed off),
  // or when all Round 1 tee times have passed and the member has no pick yet (window permanently closed).
  // Also hide when it's a playoff week and the user is not in the current playoff round.
  const isPlayoffNonParticipant = myPod?.is_playoff_week && !myPod?.is_in_playoffs;
  const pickActionAvailable = !isPlayoffNonParticipant && (hasLiveTournament
    ? (!myLivePick?.is_locked && !(liveTournament?.all_r1_teed_off && !myLivePick))
    : nextTournamentIsGloballyNext);

  // Map submitted picks by tournament id for quick lookup
  const picksByTournamentId = new Map(picks?.map((p) => [p.tournament_id, p]) ?? []);

  const playoffPicksByTournamentId = new Map(
    (myPlayoffPicks ?? []).map((p) => [p.tournament_id, p])
  );

  // Set of tournament IDs that belong to a playoff round — derived directly from
  // the is_playoff_round field on each LeagueTournamentOut (set by the backend when
  // the tournament is assigned to a PlayoffRound for this league). This is the
  // authoritative source; bracket/myPod/myPicks are not needed for this check.
  const playoffTournamentIds = useMemo(
    () => new Set((leagueTournaments ?? []).filter((t) => t.is_playoff_round).map((t) => t.id)),
    [leagueTournaments]
  );

  // For viewing another member: extract their picks from the bracket
  const otherMemberPlayoffMap = (() => {
    if (isViewingSelf || !viewingUserId || !bracket) return new Map<string, OtherPlayoffEntry>();
    const m = new Map<string, OtherPlayoffEntry>();
    for (const round of bracket.rounds) {
      if (!round.tournament_id) continue;
      for (const pod of round.pods) {
        const member = pod.members.find((mb) => mb.user_id === viewingUserId);
        if (!member) continue;
        m.set(round.tournament_id, {
          status: round.status,
          picks: pod.picks.filter((p) => p.pod_member_id === member.id),
          total_points: member.total_points,
          is_picks_visible: pod.is_picks_visible,
        });
      }
    }
    return m;
  })();

  // Finished regular-season tournaments, oldest first. Playoff rounds have their own totals, and a
  // tournament whose prize money isn't official yet doesn't count toward the standings.
  const weeks: Week[] = (leagueTournaments ?? [])
    .filter((t) => t.status === "completed" && !t.is_playoff_round && !t.scoring_pending)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .map((t) => {
      const pick = picksByTournamentId.get(t.id);
      return {
        id: t.id,
        name: fmtTournamentName(t.name),
        startDate: t.start_date,
        endDate: t.end_date,
        golfer: pick?.golfer.name ?? null,
        finish: pick && pickFinish(pick),
        multiplier: tournamentNote(t.status, t.effective_multiplier),
        points: pick ? pick.points_earned ?? 0 : league?.no_pick_penalty ?? 0,
        missedCut: pick?.golfer_status === "CUT",
      };
    });

  // Purchase gate
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} />;
  }

  const needed = [tournamentsQuery, leagueQuery, myPicksQuery];
  if (needed.some((q) => q.isLoading)) {
    return <MyPicksSkeleton />;
  }
  const failed = [...needed, allPicksQuery].filter((q) => q.isLoadingError);

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className={PAGE_TITLE}>Picks</h1>
        {pickActionAvailable && failed.length === 0 && (
          <Link to={`/leagues/${leagueId}/pick`} className={BUTTON}>
            {hasPickForNext || myLivePick ? "Change pick" : "Make pick"}
          </Link>
        )}
      </div>

      {/* Member selector */}
      {members.length > 1 && (
        <MemberDropdown
          members={members}
          viewingUserId={viewingUserId}
          onSelectUser={setSelectedUserId}
        />
      )}

      {failed.length > 0 ? (
        <LoadError what={isViewingSelf ? "your picks" : "these picks"} onRetry={() => failed.forEach((q) => void q.refetch())} />
      ) : picks === null ? (
        <SkeletonBlock className="h-96 w-full" />
      ) : (
        <>
          <SeasonTotalCard
            weeks={weeks}
            place={weeks.length > 0 && standings ? placeLine(standings.rows, viewingUserId) : null}
            hasPlayoffs={playoffTournamentIds.size > 0}
          />
          <PicksTable
            leagueId={leagueId!}
            league={league}
            leagueTournaments={leagueTournaments ?? []}
            isViewingSelf={isViewingSelf}
            nextTournament={nextTournament}
            liveTournament={liveTournament}
            hasTeeTimesForNext={hasTeeTimesForNext}
            picksByTournamentId={picksByTournamentId}
            playoffTournamentIds={playoffTournamentIds}
            playoffPicksByTournamentId={playoffPicksByTournamentId}
            otherMemberPlayoffMap={otherMemberPlayoffMap}
            myPod={myPod}
          />
        </>
      )}
    </div>
  );
}
