/**
 * Dashboard — per-league home page.
 *
 * One card for the current tournament and what it means for this member, or the
 * season result once every tournament is played. Then the top of the standings.
 */

import { useEffect, type ComponentProps } from "react";
import { Link, useParams } from "react-router-dom";
import { useLeague, useLeagueLink, useLeagueTournaments, useIsManager, useLeaguePurchase, useSeason } from "../hooks/useLeague";
import { formatOrdinal, formatPoints, formatRank, theTournament, tournamentTitle } from "../utils";
import { useMyPicks, useStandings, useTournamentField, useTournamentLeaderboard, useTournaments, useTournamentSyncStatus } from "../hooks/usePick";
import { useBracket, useMyPlayoffPicks, useMyPlayoffPod, usePlayoffMatch } from "../hooks/usePlayoff";
import { useAuthStore } from "../store/authStore";
import { Board } from "../components/Board";
import { LoadError } from "../components/LoadError";
import { PlanRequired } from "../components/PlanRequired";
import { RenewalCard } from "../components/RenewalCard";
import { DashboardSkeleton, SkeletonStandingsTable } from "../components/Skeleton";
import { StandingsTable } from "../components/StandingsTable";
import { currentRound, fmtTeeDay, fmtTeeShort, outLine, scoreFacts, scoreLine, teesOff, todayLine } from "../components/leaderboard/scores";
import type { StandingsRow } from "../api/endpoints";
import { BUTTON_SECONDARY, PAGE_TITLE, SECTION_TITLE, TEXT_LINK } from "../styles";

/** Who won, or how many share first place. */
function winnerLine(rows: StandingsRow[], season: string): string {
  const first = rows.filter((r) => r.rank === 1);
  if (first.length === 1) return `${first[0].display_name} won the ${season}`;
  if (first.length === 2) return `${first[0].display_name} and ${first[1].display_name} tied for first`;
  return `${first.length} members tied for first`;
}

export function Dashboard() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const season = useSeason();
  const link = useLeagueLink(leagueId!);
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

  const pickPath = link("/pick");
  // Only show the playoff button after the bracket is seeded (regular season complete + earnings published).
  const playoffSeeded = !!bracket && bracket.rounds.length > 0;

  const bracketAction = { to: link("/standings?view=bracket"), label: "See bracket" };

  /** What the current tournament means for this member. */
  function weekCard(t: NonNullable<typeof active>) {
    // Pick window is open when the tournament is in_progress, or when it's the globally-next
    // scheduled PGA tournament. If the league skipped a PGA event, picks stay closed until that
    // event completes and its earnings publish. Events with the same start_date don't block each other.
    const nextStart = globalScheduled.map((g) => g.start_date).sort()[0];
    const pickWindowOpen = isLive || (!globalInProgress.some((g) => g.start_date < t.start_date) && t.start_date === nextStart);
    const preceding = [...globalInProgress, ...globalScheduled]
      .filter((g) => g.start_date < t.start_date)
      .sort((a, b) => b.start_date.localeCompare(a.start_date))[0];

    const entries = leaderboard?.entries ?? [];
    const round = currentRound(entries);
    const firstTee = (field ?? []).flatMap((g) => g.tee_time ?? []).sort()[0];
    const leaderboardAction = isLive ? { to: link(`/tournaments/${t.id}`), label: "Leaderboard" } : undefined;

    const top = tournamentTitle(t);

    if (myPod?.is_playoff_week) {
      if (!myPod.is_in_playoffs) {
        return <Board {...top} label={match} title="You’re not in this round" action={bracketAction} />;
      }
      if (!isLive && (myPod.round_status === "drafting" || myPod.round_status === "pending")) {
        return myPod.has_submitted ? (
          <Board
            {...top}
            label={match}
            title="Rankings saved"
            text="You’ll get your golfers when the tournament starts."
            action={{ to: pickPath, label: "Change rankings" }}
          />
        ) : (
          <Board
            {...top}
            label={match}
            title="Rank your golfers"
            text={myPod.deadline && `Rankings lock ${fmtTeeDay(myPod.deadline)}.`}
            action={{ to: pickPath, label: "Rank golfers" }}
          />
        );
      }
      const golfers = (myPlayoffPicks?.find((p) => p.tournament_id === myPod.tournament_id)?.picks ?? []).map((p) => ({
        pgaTourId: p.golfer_pga_tour_id,
        name: p.partner_name ? `${p.golfer_name} and ${p.partner_name}` : p.golfer_name,
        entry: entries.find((e) => e.golfer_pga_tour_id === p.golfer_pga_tour_id),
      }));
      if (golfers.length > 0) {
        const only = golfers.length === 1 ? golfers[0].entry : undefined;
        return (
          <Board
            {...top}
            label={match ?? "Your golfers"}
            golfers={golfers.map(({ entry, ...g }) => ({ ...g, note: entry && (scoreLine(entry) ?? todayLine(entry, round)) }))}
            text={only && (outLine(only) ?? (only.total_score_to_par === null && todayLine(only, round)))}
            facts={only && scoreFacts(only, round)}
            action={bracketAction}
          />
        );
      }
      return myPod.has_submitted ? (
        <Board {...top} label={match} title="Rankings saved" text="Your golfers will show here once they’re assigned." action={bracketAction} />
      ) : (
        <Board
          {...top}
          label={match}
          title="You didn’t rank any golfers"
          text={league!.no_pick_penalty < 0
            ? `Each pick left empty costs ${formatPoints(-league!.no_pick_penalty, false)}.`
            : "Picks left empty score no points."}
          action={bracketAction}
        />
      );
    }

    // Bracket can't be seeded yet
    if (myPod?.playoff_scoring_pending) {
      const pending = myPod.scoring_pending_tournament_name;
      return (
        <Board
          {...top}
          title="Playoffs are next"
          text={`The bracket is set once the prize money ${pending ? `from ${theTournament(pending)} ` : ""}is official.`}
        />
      );
    }

    const pick = myPicks.find((p) => p.tournament_id === t.id);
    if (pick) {
      const inField = field?.find((g) => g.id === pick.golfer_id);
      const entry = entries.find((e) => e.golfer_id === pick.golfer_id || e.partner_golfer_id === pick.golfer_id);
      const scores = entry ? scoreFacts(entry, round) : [];
      const out = entry && outLine(entry);
      const started = scores.length > 0 || !!out;
      const golfers = [{
        pgaTourId: pick.golfer.pga_tour_id,
        name: inField?.partner_name ? `${pick.golfer.name} and ${inField.partner_name}` : pick.golfer.name,
      }];
      return (
        <Board
          {...top}
          label="Your pick"
          golfers={golfers}
          text={out
            ? entry.status === "CUT" ? `${out}, no points this week` : out
            : !started && !inField?.tee_time && !pick.is_locked && "You can change it until they tee off."}
          facts={scores}
          tee={!started && inField?.tee_time ? teesOff(inField.tee_time) : undefined}
          action={!pick.is_locked && !started && pickWindowOpen ? { to: pickPath, label: "Change pick" } : leaderboardAction}
        />
      );
    }

    if (t.all_r1_teed_off) {
      const penalty = league!.no_pick_penalty;
      return (
        <Board
          {...top}
          title="No pick this week"
          text={penalty ? "Taken off once the prize money is official" : "No points this week"}
          facts={penalty ? [[formatPoints(penalty, false), "Off your total"]] : undefined}
          action={leaderboardAction}
        />
      );
    }
    if (!pickWindowOpen) {
      return (
        <Board
          {...top}
          title="Picks aren’t open yet"
          text={preceding
            ? `They open once ${theTournament(preceding.name)} finishes and its prize money is official.`
            : "Check back soon."}
        />
      );
    }
    return (
      <Board
        {...top}
        title="Who’s your pick?"
        text={isLive
          ? "You can still pick anyone who hasn’t teed off."
          : !firstTee && "You can change your pick until your golfer tees off."}
        tee={!isLive && firstTee ? { text: `First tee time is ${fmtTeeDay(firstTee)}`, fact: [fmtTeeShort(firstTee), "First tee time"] } : undefined}
        action={{ to: pickPath, label: "Choose a golfer" }}
      />
    );
  }

  /** Every tournament is played and paid. The playoff result comes first when there is one. */
  function seasonCard() {
    if (!standings || standings.rows.length === 0) return null; // The standings section below shows the loading, failed or empty state
    const { rows, season_year } = standings;
    const me = rows.find((r) => r.user_id === currentUserId);

    // The final round's match decides the champion
    const finalRound = bracket?.rounds[bracket.rounds.length - 1];
    const final = finalRound?.status === "completed" ? finalRound.pods[0] : undefined;
    const champion = final?.members.find((m) => m.user_id === final.winner_user_id);
    const runnerUp = final?.members.find((m) => m.user_id !== final.winner_user_id);
    const iWonPlayoffs = champion !== undefined && champion.user_id === currentUserId;
    const iLostFinal = champion !== undefined && runnerUp?.user_id === currentUserId;

    const played = tournaments.filter((t) => t.status === "completed" && !t.is_playoff_round);
    const picked = played.filter((t) => myPicks.some((p) => p.tournament_id === t.id)).length;
    const result = ((): Pick<ComponentProps<typeof Board>, "trophy" | "title" | "text"> => {
      if (champion) {
        const inFinal = champion.total_points !== null ? `${formatPoints(champion.total_points, false)} in the final` : "";
        if (iLostFinal) return { trophy: 2, title: "2nd in the playoffs", text: `${champion.display_name} won${inFinal && ` with ${inFinal}`}` };
        return {
          trophy: 1,
          title: iWonPlayoffs ? "You won the playoffs!" : `${champion.display_name} won the playoffs`,
          text: [inFinal, runnerUp && `beating ${runnerUp.display_name}`].filter(Boolean).join(", "),
        };
      }
      if (playoffSeeded) return { title: "The playoff results aren’t final yet" };
      const winner = winnerLine(rows, "season");
      if (!me || me.rank > 3) return { title: winner };
      const trophy = me.rank as 1 | 2 | 3;
      if (me.is_tied) return { trophy, title: `You tied for ${formatOrdinal(me.rank)}`, text: winner };
      if (me.rank > 1) return { trophy, title: `You finished ${formatOrdinal(me.rank)}`, text: winner };
      return { trophy, title: "You won!", text: rows[1] && `${formatPoints(me.total_points - rows[1].total_points, false)} ahead of 2nd` };
    })();
    const mine = iWonPlayoffs || iLostFinal || (!playoffSeeded && !!me && me.rank <= 3);

    return (
      <Board
        name={`${season_year} season`}
        status="Final"
        details={[`${rows.length} ${rows.length === 1 ? "member" : "members"}`, `${played.length} ${played.length === 1 ? "tournament" : "tournaments"}`]}
        over
        {...result}
        facts={me && [
          [formatPoints(me.total_points), mine ? "Points" : "Your points"],
          [me.is_tied ? formatRank(me.rank, true) : formatOrdinal(me.rank), playoffSeeded ? (mine ? "Season place" : "Your place") : `of ${rows.length}`],
          [`${picked} of ${played.length}`, "Picks made"],
        ]}
        action={playoffSeeded ? bracketAction : { to: link("/standings?view=standings&expand=1"), label: "Full standings" }}
      />
    );
  }

  const pending = active ? undefined : tournaments.find((t) => t.scoring_pending);
  const isSeasonOver = !active && !pending && tournaments.some((t) => t.status === "completed");

  return (
    <div className="space-y-6">
      <h1 className={`${PAGE_TITLE} break-words`}>{league.name}</h1>

      {active ? weekCard(active) : pending ? (
        <Board
          {...tournamentTitle(pending)}
          title="Waiting for official prize money"
          text="The standings update once it’s in."
          action={{ to: link(`/tournaments/${pending.id}`), label: "Leaderboard" }}
        />
      ) : isSeasonOver ? seasonCard() : (
        <Board
          name="Schedule"
          title="No tournaments yet"
          text={isManager ? "Choose the tournaments your league plays." : "Your league manager hasn’t set up the schedule."}
          action={isManager ? { to: link("/manage"), label: "Manage league" } : undefined}
        />
      )}

      {!active && !season && <RenewalCard leagueId={leagueId!} />}

      <section className="space-y-3 pt-2">
        <div className="flex items-center justify-between gap-x-4 flex-wrap">
          <div>
            <h2 className={SECTION_TITLE}>Standings</h2>
            {standings?.rows[0]?.last_result && (
              <p className="text-sm text-gray-600">After {theTournament(standings.rows[0].last_result.tournament_name)}</p>
            )}
          </div>
          {playoffSeeded && !isSeasonOver && (
            <Link to={link("/standings?view=bracket")} className={TEXT_LINK}>Playoff Bracket</Link>
          )}
        </div>
        {standings ? (
          <>
            <StandingsTable leagueId={leagueId!} rows={standings.rows} />
            {standings.rows.length > 5 && !(isSeasonOver && !playoffSeeded) && (
              <p className="text-center">
                <Link to={link("/standings?view=standings&expand=1")} className={TEXT_LINK}>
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

      {/* Quick links */}
      <div className="flex justify-center gap-2">
        <Link to={link("/roster")} className={BUTTON_SECONDARY}>League Roster</Link>
        {!season && <Link to={link("/rules")} className={BUTTON_SECONDARY}>League Rules</Link>}
      </div>
    </div>
  );
}
