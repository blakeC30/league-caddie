/**
 * Dashboard — per-league home page.
 *
 * Shows the current tournament beside the member's own week, then the top of the
 * standings. Once every tournament is played: the playoff champion and the season result.
 */

import { useEffect, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useLeague, useLeagueTournaments, useIsManager, useLeaguePurchase } from "../hooks/useLeague";
import { formatOrdinal, formatPoints, theTournament } from "../utils";
import { useMyPicks, useStandings, useTournamentField, useTournamentLeaderboard, useTournaments, useTournamentSyncStatus } from "../hooks/usePick";
import { useBracket, useMyPlayoffPicks, useMyPlayoffPod, usePlayoffMatch } from "../hooks/usePlayoff";
import { useAuthStore } from "../store/authStore";
import { Board } from "../components/Board";
import { GolferAvatar } from "../components/GolferAvatar";
import { LoadError } from "../components/LoadError";
import { Medal } from "../components/Medal";
import { PlanRequired } from "../components/PlanRequired";
import { DashboardSkeleton, SkeletonStandingsTable } from "../components/Skeleton";
import { StandingsTable } from "../components/StandingsTable";
import { TournamentFacts } from "../components/TournamentFacts";
import { Trophy } from "../components/Trophy";
import { GolferLines } from "../components/leaderboard/GolferLines";
import { currentRound, fmtTeeDay, gapLine, leadLine, scoreLine, todayLine } from "../components/leaderboard/scores";
import type { LeaderboardEntry, StandingsRow } from "../api/endpoints";
import { BUTTON_SECONDARY, CARD, FOCUS_ON_GREEN, PAGE_TITLE, SECTION_TITLE, STATUS, TEXT_LINK } from "../styles";

const PHOTO = "size-28 sm:size-36";
const LINK_ON_GREEN = `inline-flex items-center min-h-11 font-medium text-white underline underline-offset-4 rounded-lg ${FOCUS_ON_GREEN}`;

/** The member's half of a board: a line, the large line, a line. */
function Says({ label, title, children }: { label?: string; title: string; children?: ReactNode }) {
  return (
    <>
      {label && <p className="mb-1 font-semibold">{label}</p>}
      <p className="font-display text-3xl sm:text-4xl font-bold leading-tight">{title}</p>
      {children && <div className="mt-2">{children}</div>}
    </>
  );
}

/** Who won, or how many share first place. */
function winnerLine(rows: StandingsRow[], season: string): string {
  const first = rows.filter((r) => r.rank === 1);
  if (first.length === 1) return `${first[0].display_name} won the ${season}`;
  if (first.length === 2) return `${first[0].display_name} and ${first[1].display_name} tied for first`;
  return `${first.length} members tied for first`;
}

export function Dashboard() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const leagueQuery = useLeague(leagueId!);
  const league = leagueQuery.data;

  useEffect(() => {
    document.title = league ? `${league.name} — League Caddie` : "League Caddie";
  }, [league]);

  const tournamentsQuery = useLeagueTournaments(leagueId!);
  const scheduledQuery = useTournaments("scheduled");
  const inProgressQuery = useTournaments("in_progress");
  const picksQuery = useMyPicks(leagueId!);
  const needed = [leagueQuery, tournamentsQuery, scheduledQuery, inProgressQuery, picksQuery];
  const tournaments = tournamentsQuery.data ?? [];
  const globalScheduled = scheduledQuery.data ?? [];
  const globalInProgress = inProgressQuery.data ?? [];
  const myPicks = picksQuery.data ?? [];

  const { data: standings, isLoadingError: standingsFailed, refetch: refetchStandings } = useStandings(leagueId!);
  const { data: bracket } = useBracket(leagueId!);
  const match = usePlayoffMatch(leagueId!);
  const { data: myPod, isLoading: podLoading } = useMyPlayoffPod(leagueId!);
  const { data: myPlayoffPicks } = useMyPlayoffPicks(leagueId!);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const isManager = useIsManager(leagueId!);
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");

  // The "active" tournament is any in_progress one, or the soonest scheduled one.
  const active =
    tournaments.find((t) => t.status === "in_progress") ??
    tournaments.filter((t) => t.status === "scheduled").sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
  const isLive = active?.status === "in_progress";
  const { data: leaderboard } = useTournamentLeaderboard(isLive ? active.id : undefined);
  useTournamentSyncStatus(isLive ? active.id : undefined);
  const { data: field } = useTournamentField(active?.id);

  // Purchase gate — before errors, because the other requests can fail without a plan
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} />;
  }

  if (needed.some((q) => q.isLoadingError)) {
    return (
      <div className="space-y-6">
        <h1 className={`${PAGE_TITLE} break-words`}>{league?.name ?? "Dashboard"}</h1>
        <LoadError what="this league" onRetry={() => needed.forEach((q) => { if (q.isLoadingError) void q.refetch(); })} />
      </div>
    );
  }
  if (!league || podLoading || needed.some((q) => q.isLoading)) {
    return <DashboardSkeleton />;
  }

  const pickPath = `/leagues/${leagueId}/pick`;
  // Only show the playoff button after the bracket is seeded (regular season complete + earnings published).
  const playoffSeeded = !!bracket && bracket.rounds.length > 0;

  /** The current tournament beside what it means for this member. */
  function weekBoard(t: NonNullable<typeof active>) {
    // Pick window is open when the tournament is in_progress, or when it's the globally-next
    // scheduled PGA tournament. If the league skipped a PGA event, picks stay closed until that
    // event completes and its earnings publish. Events with the same start_date don't block each other.
    const nextStart = globalScheduled.map((g) => g.start_date).sort()[0];
    const pickWindowOpen = isLive || (!globalInProgress.some((g) => g.start_date < t.start_date) && t.start_date === nextStart);
    const preceding = [...globalInProgress, ...globalScheduled]
      .filter((g) => g.start_date < t.start_date)
      .sort((a, b) => b.start_date.localeCompare(a.start_date))[0];

    const entries = leaderboard?.entries ?? [];
    const lead = leadLine(entries);
    const round = currentRound(entries);
    const teeTimes = (field ?? []).flatMap((g) => g.tee_time ?? []).sort();

    const facts = (
      <TournamentFacts tournament={t} extra={myPod?.is_playoff_week && "Playoff"}>
        {lead && <p className="mt-3">{lead}</p>}
        {(isLive || teeTimes.length > 0) && (
          <p className="mt-2">
            <Link to={`/leagues/${leagueId}/tournaments/${t.id}`} className={LINK_ON_GREEN}>
              {isLive ? "See leaderboard" : "See tee times"}
            </Link>
          </p>
        )}
      </TournamentFacts>
    );
    const mark = (
      <span aria-hidden="true" className="max-sm:hidden md:max-lg:hidden flex size-28 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-white text-5xl font-bold">?</span>
    );
    const board = (tone: keyof typeof STATUS, says: ReactNode, photo?: ReactNode) => (
      <Board tournament={facts} tone={tone} photo={photo}>{says}</Board>
    );

    /** One golfer large, or several in a list, with scores once they have started. */
    const golfersBoard = (golfers: { pgaTourId: string; name: string; entry?: LeaderboardEntry }[], waiting: ReactNode, playoff?: string) => {
      if (golfers.length > 1) {
        return board("golfer", (
          <>
            <p className="font-semibold">{playoff}</p>
            <GolferLines golfers={golfers.map((g) => ({ ...g, note: g.entry && (scoreLine(g.entry) ?? todayLine(g.entry, round)) }))} />
          </>
        ));
      }
      const [g] = golfers;
      const score = g.entry && scoreLine(g.entry);
      const photo = <GolferAvatar pgaTourId={g.pgaTourId} name={g.name} className={PHOTO} />;
      if (!score) return board("golfer", <Says label={playoff ?? "Your pick"} title={g.name}>{waiting}</Says>, photo);
      return board("golfer", (
        <Says label={playoff ? g.name : `Your pick, ${g.name}`} title={score}>
          <p>{g.entry!.status === "CUT" ? "No points this week" : todayLine(g.entry!, round) ?? gapLine(g.entry!, entries)}</p>
          {playoff && <p className="mt-2 font-semibold text-balance">{playoff}</p>}
        </Says>
      ), photo);
    };

    if (myPod?.is_playoff_week) {
      if (!myPod.is_in_playoffs) {
        return board("soon", <Says label={match} title="You’re not in this round" />);
      }
      if (!isLive && (myPod.round_status === "drafting" || myPod.round_status === "pending")) {
        return myPod.has_submitted
          ? board("golfer", (
              <Says label={match} title="Rankings saved">
                <p>You’ll get your golfers when the tournament starts.</p>
                <Link to={pickPath} className={`${STATUS.golfer.button} mt-4`}>Change rankings</Link>
              </Says>
            ))
          : board("act", (
              <Says label={match} title="Rank your golfers">
                {myPod.deadline && <p>Rankings lock {fmtTeeDay(myPod.deadline)}.</p>}
                <Link to={pickPath} className={`${STATUS.act.button} mt-5`}>Rank golfers</Link>
              </Says>
            ));
      }
      const picks = myPlayoffPicks?.find((p) => p.tournament_id === myPod.tournament_id)?.picks ?? [];
      if (picks.length > 0) {
        return golfersBoard(picks.map((p) => ({
          pgaTourId: p.golfer_pga_tour_id,
          name: p.partner_name ? `${p.golfer_name} and ${p.partner_name}` : p.golfer_name,
          entry: entries.find((e) => e.golfer_pga_tour_id === p.golfer_pga_tour_id),
        })), null, match);
      }
      return myPod.has_submitted
        ? board("golfer", <Says label={match} title="Rankings saved">Your golfers will show here once they’re assigned.</Says>)
        : board("missed", (
            <Says label={match} title="You didn’t rank any golfers">
              {league!.no_pick_penalty < 0
                ? `Each pick left empty costs ${formatPoints(-league!.no_pick_penalty, false)}.`
                : "Picks left empty score no points."}
            </Says>
          ));
    }

    // Bracket can't be seeded yet
    if (myPod?.playoff_scoring_pending) {
      const pending = myPod.scoring_pending_tournament_name;
      return board("soon", (
        <Says title="Playoffs are next">
          The bracket is set once the prize money {pending && `from ${theTournament(pending)} `}is official.
        </Says>
      ));
    }

    const pick = myPicks.find((p) => p.tournament_id === t.id);
    if (pick) {
      const tee = field?.find((g) => g.id === pick.golfer_id)?.tee_time;
      return golfersBoard([{
        pgaTourId: pick.golfer.pga_tour_id,
        name: pick.golfer.name,
        entry: entries.find((e) => e.golfer_id === pick.golfer_id || e.partner_golfer_id === pick.golfer_id),
      }], !pick.is_locked && (
        <>
          <p>{tee ? `Tees off ${fmtTeeDay(tee)}` : "You can change it until they tee off."}</p>
          {pickWindowOpen && <Link to={pickPath} className={`${STATUS.golfer.button} mt-4`}>Change pick</Link>}
        </>
      ));
    }

    if (t.all_r1_teed_off) {
      const penalty = league!.no_pick_penalty;
      return board("missed", (
        <Says label="No pick this week" title={penalty ? formatPoints(penalty, false) : "No points"}>
          <p>{penalty ? "Taken off your total once the prize money is official" : "Every golfer has teed off."}</p>
        </Says>
      ));
    }
    if (!pickWindowOpen) {
      return board("soon", (
        <Says label="Your pick" title="Picks aren’t open yet">
          <p>
            {preceding
              ? `They open once ${theTournament(preceding.name)} finishes and its prize money is official.`
              : "Check back soon."}
          </p>
        </Says>
      ));
    }
    return board("act", (
      <Says title="Who’s your pick?">
        <p>
          {isLive
            ? "You can still pick anyone who hasn’t teed off."
            : teeTimes[0]
            ? `First tee time is ${fmtTeeDay(teeTimes[0])}.`
            : "You can change your pick until your golfer tees off."}
        </p>
        <Link to={pickPath} className={`${STATUS.act.button} mt-5`}>Choose a golfer</Link>
      </Says>
    ), mark);
  }

  /** Every tournament is played and paid. */
  function seasonOver() {
    if (!standings) return null; // The standings section below shows the loading or failed state
    const { rows, season_year } = standings;
    const me = rows.find((r) => r.user_id === currentUserId);

    // The final round's match decides the champion
    const finalRound = bracket?.rounds[bracket.rounds.length - 1];
    const final = finalRound?.status === "completed" ? finalRound.pods[0] : undefined;
    const champion = final?.members.find((m) => m.user_id === final.winner_user_id);
    const runnerUp = final?.members.find((m) => m.user_id !== final.winner_user_id);

    const best = myPicks
      .filter((p) => p.points_earned !== null && p.points_earned > 0 && tournaments.some((t) => t.id === p.tournament_id && !t.is_playoff_round))
      .sort((a, b) => b.points_earned! - a.points_earned!)[0];
    const iWonPlayoffs = champion !== undefined && champion.user_id === currentUserId;
    const iLostFinal = champion !== undefined && runnerUp?.user_id === currentUserId;
    const place = iWonPlayoffs ? 1 : iLostFinal ? 2 : !playoffSeeded && me && me.rank <= 3 ? (me.rank as 1 | 2 | 3) : null;

    return (
      <>
        {champion && (
          <section className={`flex items-center gap-4 rounded-xl p-5 sm:p-8 ${STATUS.golfer.panel}`}>
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold">Playoff champion</h2>
              {/* Long names get a smaller size on phones so they don't break mid-word beside the trophy */}
              <p className={`mt-1 font-display font-bold leading-none break-words sm:text-6xl ${champion.display_name.length > 8 ? "text-3xl" : "text-[40px]"}`}>
                {champion.display_name}
              </p>
              {champion.total_points !== null && (
                <p className="mt-3 tabular-nums">
                  {formatPoints(champion.total_points, false)} in the final
                  {runnerUp && `, beating ${runnerUp.display_name}`}
                </p>
              )}
              <Link to={`/leagues/${leagueId}/standings?view=bracket`} className={`${LINK_ON_GREEN} mt-2`}>See bracket</Link>
            </div>
            <Trophy place={1} className="size-20 sm:size-36" />
          </section>
        )}

        {rows.length > 0 && (
          <Board
            tone="over"
            photo={place && <Trophy place={place} className="size-20 sm:size-28" />}
            tournament={
              <>
                <h2 className="text-2xl sm:text-3xl font-bold leading-tight text-balance">{winnerLine(rows, playoffSeeded ? "regular season" : "season")}</h2>
                <p className="mt-2 text-green-100">{season_year} season, {rows.length} member{rows.length === 1 ? "" : "s"}</p>
                <ol className="mt-5 space-y-2">
                  {rows.slice(0, 3).map((row) => (
                    <li key={row.user_id} className="flex items-center gap-3">
                      <Medal rank={row.rank} isTied={row.is_tied} />
                      <span className="min-w-0 flex-1 font-semibold">{row.display_name}</span>
                      <span className="tabular-nums">
                        <span className="sm:hidden">{formatPoints(row.total_points)}</span>
                        <span className="max-sm:hidden">{formatPoints(row.total_points, false)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                {playoffSeeded && !champion && <p className="mt-4 font-semibold">The playoff results aren’t final yet.</p>}
                <div className="mt-3 flex flex-wrap gap-x-6">
                  {playoffSeeded && !champion && (
                    <Link to={`/leagues/${leagueId}/standings?view=bracket`} className={LINK_ON_GREEN}>See bracket</Link>
                  )}
                  <Link to={`/leagues/${leagueId}/standings?view=standings&expand=1`} className={LINK_ON_GREEN}>Full standings</Link>
                </div>
              </>
            }
          >
            {me && (
              <>
                <p className="font-display text-xl font-bold">
                  {iWonPlayoffs
                    ? "You won the playoffs!"
                    : iLostFinal
                    ? "2nd in the playoffs"
                    : me.rank === 1 && !me.is_tied && !playoffSeeded
                    ? "You won!"
                    : `You ${me.is_tied ? "tied for" : "finished"} ${formatOrdinal(me.rank)}`}
                </p>
                <p className="mt-1">
                  {iWonPlayoffs || iLostFinal ? `${me.is_tied ? "Tied for " : ""}${formatOrdinal(me.rank)} of` : "Out of"} {rows.length} members {playoffSeeded ? "in the regular season" : "this season"}
                </p>
                <p className="mt-3 tabular-nums">{formatPoints(me.total_points, false)} in total</p>
                {best && <p className="tabular-nums">Best pick: {best.golfer.name}, {formatPoints(best.points_earned)}</p>}
              </>
            )}
          </Board>
        )}
      </>
    );
  }

  const pending = active ? undefined : tournaments.find((t) => t.scoring_pending);
  const isSeasonOver = !active && !pending && tournaments.some((t) => t.status === "completed");

  return (
    <div className="space-y-6">
      <h1 className={`${PAGE_TITLE} break-words`}>{league.name}</h1>

      {active ? weekBoard(active) : pending ? (
        <Board tournament={<TournamentFacts tournament={pending} extra="Final" />} tone="soon">
          <Says label="Nearly there" title="Waiting for official prize money">
            <p>
              {theTournament(pending.name).replace(/^t/, "T")} is over. The standings update once its prize money is official.
            </p>
          </Says>
        </Board>
      ) : isSeasonOver ? seasonOver() : (
        <div className={CARD}>
          <h2 className={SECTION_TITLE}>No tournaments scheduled</h2>
          <p className="mt-1 text-sm text-gray-600 max-w-prose">
            {isManager
              ? "Choose your tournaments on the Manage page."
              : "Your league manager hasn’t set up the tournament schedule yet."}
          </p>
        </div>
      )}

      {/* The season board already shows the top three */}
      {!(isSeasonOver && standings) && (
        <section className="space-y-3 pt-2">
          <div className="flex items-center justify-between gap-x-4 flex-wrap">
            <div>
              <h2 className={SECTION_TITLE}>Standings</h2>
              {standings?.rows[0]?.last_result && (
                <p className="text-sm text-gray-600">After {theTournament(standings.rows[0].last_result.tournament_name)}</p>
              )}
            </div>
            {playoffSeeded && (
              <Link to={`/leagues/${leagueId}/standings?view=bracket`} className={TEXT_LINK}>Playoff Bracket</Link>
            )}
          </div>
          {standings ? (
            <>
              <StandingsTable leagueId={leagueId!} rows={standings.rows} />
              {standings.rows.length > 5 && (
                <p className="text-center">
                  <Link to={`/leagues/${leagueId}/standings?view=standings&expand=1`} className={TEXT_LINK}>
                    View all {standings.rows.length} members
                  </Link>
                </p>
              )}
            </>
          ) : standingsFailed ? (
            <LoadError what="the standings" onRetry={() => void refetchStandings()} />
          ) : (
            <SkeletonStandingsTable rows={5} />
          )}
        </section>
      )}

      {/* Quick links */}
      <div className="flex justify-center gap-2">
        <Link to={`/leagues/${leagueId}/roster`} className={BUTTON_SECONDARY}>League Roster</Link>
        <Link to={`/leagues/${leagueId}/rules`} className={BUTTON_SECONDARY}>League Rules</Link>
      </div>
    </div>
  );
}
