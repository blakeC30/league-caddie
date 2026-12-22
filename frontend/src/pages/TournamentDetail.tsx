/**
 * TournamentDetail — full leaderboard for a single tournament with expandable
 * hole-by-hole scorecards.
 *
 * Route: /leagues/:leagueId/tournaments/:tournamentId
 * Accessible by clicking any in_progress or completed row on the MyPicks page.
 *
 * Column order: the four columns that matter come first so phones show them without scrolling.
 *   Pos | Golfer | Score | [Thru | Today] or [Earnings] | R1 | R2 | R3 | R4 | [PO...]
 *
 * - Score  = total score to par for the tournament (E, -10, +2)
 * - R1–R4  = score to par for that individual round; blank if not yet played
 * - PO     = playoff round columns, only when any golfer has round_number > 4
 * - Earnings = raw prize money in USD, only shown when tournament is completed
 */

import React, { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ClearableInput } from "../components/ClearableInput";
import { useMyPicks, useTournamentLeaderboard, useTournamentSyncStatus, useGolferScorecard, useTournamentField } from "../hooks/usePick";
import { useLeaguePurchase, useLeagueTournaments } from "../hooks/useLeague";
import { GolferAvatar } from "../components/GolferAvatar";
import { PlanRequired } from "../components/PlanRequired";
import { BackLink } from "../components/BackLink";
import { Board } from "../components/Board";
import { LoadError } from "../components/LoadError";
import { TournamentFacts } from "../components/TournamentFacts";
import { GolferLines } from "../components/leaderboard/GolferLines";
import { currentRound, entryName, fmtStp, fmtTeeDay, fmtTeeTime, gapLine, leaders, onePerTeam, posLabel, scoreLine, todayLine } from "../components/leaderboard/scores";
import { useMyPlayoffPicks, useMyPlayoffPod, usePlayoffMatch } from "../hooks/usePlayoff";
import { TournamentDetailSkeleton, SkeletonBlock } from "../components/Skeleton";
import { fmtTournamentName, formatPoints } from "../utils";
import { CARD, FOCUS, FOCUS_INSET, PAGE_TITLE, ROW_MINE, SECTION_TITLE, STATUS, TABLE_HEAD, TEXT_LINK } from "../styles";
import type { LeaderboardEntry, HoleResult, HoleScore, RoundSummary } from "../api/endpoints";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function stpClass(stp: number | null | undefined): string {
  if (stp == null) return "text-gray-600";
  if (stp < 0) return "text-green-700 font-semibold";
  if (stp > 0) return "text-gray-900 font-semibold";
  return "text-gray-600";
}

/** Has a score or at least one hole played. A tee time isn't enough: round 2 times are stored days before play. */
function roundStarted(r: RoundSummary): boolean {
  return r.score !== null || (r.thru !== null && r.thru > 0);
}

function formatEarnings(usd: number | null): string {
  if (usd === null || usd === 0) return "—";
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(2)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(0)}K`;
  return `$${usd.toLocaleString()}`;
}

// Golf scorecard shapes:
//   Eagle (≤-2): double circle — rounded-full + outer ring
//   Birdie (-1):  single circle — rounded-full
//   Par (0):      no shape — plain text
//   Bogey (+1):   single square — rounded-sm border
//   Double (+2):  double square — rounded-sm border + outer ring
//   Triple+ (≥3): double square (same as double bogey, darker)
const RESULT_STYLES: Record<HoleResult, { chip: string; shape: "double-circle" | "circle" | "none" | "square" | "double-square" }> = {
  eagle:       { chip: "text-green-800 border border-green-700 ring-1 ring-green-700 ring-offset-2", shape: "double-circle" },
  birdie:      { chip: "text-green-800 border border-green-700",                                     shape: "circle" },
  par:         { chip: "text-gray-600",                                                              shape: "none" },
  bogey:       { chip: "text-gray-900 border border-gray-500",                                       shape: "square" },
  double_bogey:{ chip: "text-gray-900 border border-gray-500 ring-1 ring-gray-500 ring-offset-2",     shape: "double-square" },
  triple_plus: { chip: "text-gray-900 border-2 border-gray-900 ring-1 ring-gray-900 ring-offset-2",     shape: "double-square" },
};

const RESULT_LABELS: Record<HoleResult, string> = {
  eagle:       "Eagle",
  birdie:      "Birdie",
  par:         "Par",
  bogey:       "Bogey",
  double_bogey:"Double",
  triple_plus: "Triple+",
};

const LINE = <span className="block mx-auto w-3 h-px bg-gray-600" />;

function shapeClass(result: HoleResult): string {
  const { chip, shape } = RESULT_STYLES[result];
  return `${chip} ${shape === "none" ? "" : shape.endsWith("circle") ? "rounded-full" : "rounded-sm"}`;
}

const PHOTO = "size-28 sm:size-36";

/** The right half of the board: a line, the large line, then what's below it. */
function Says({ label, title, children }: { label?: string; title: string; children?: ReactNode }) {
  return (
    <>
      {label && <p className="mb-1 font-semibold">{label}</p>}
      <p className="font-display text-3xl sm:text-4xl font-bold leading-tight tabular-nums">{title}</p>
      {children && <div className="mt-2 tabular-nums">{children}</div>}
    </>
  );
}

// ---------------------------------------------------------------------------
// Scorecard panel (rendered as a full-width table row)
// ---------------------------------------------------------------------------

/** Hole, par and score rows for up to nine holes. Two of these make a round, side by side or stacked on phones. */
function HolesTable({ holes, totalLabel, total, totalClass = "text-gray-900" }: {
  holes: HoleScore[];
  totalLabel: string;
  total: number | null;
  totalClass?: string;
}) {
  return (
    <table className="w-full sm:w-[22rem] table-fixed text-xs text-center tabular-nums">
      <thead className="text-gray-600">
        <tr>
          <th scope="row" className="w-10 pb-1 text-left font-medium">Hole</th>
          {holes.map((h) => <th key={h.hole} scope="col" className="pb-1 font-medium">{h.hole}</th>)}
          <th scope="col" className="w-9 pb-1 font-medium">{totalLabel}</th>
        </tr>
      </thead>
      <tbody>
        <tr className="border-b border-gray-300 text-gray-600">
          <th scope="row" className="pb-1.5 text-left font-medium">Par</th>
          {holes.map((h) => <td key={h.hole} className="pb-1.5">{h.par ?? "—"}</td>)}
          <td className="pb-1.5">{holes.reduce((s, h) => s + (h.par ?? 0), 0) || "—"}</td>
        </tr>
        <tr>
          <th scope="row" className="pt-2 text-left font-semibold text-gray-900">Score</th>
          {holes.map((h) => (
            <td key={h.hole} className="pt-2">
              {h.score !== null && h.result
                ? <span className={`inline-flex items-center justify-center w-6 h-6 font-semibold ${shapeClass(h.result)}`}>{h.score}</span>
                : LINE}
            </td>
          ))}
          <td className={`pt-2 font-semibold ${totalClass}`}>{total ?? "—"}</td>
        </tr>
      </tbody>
    </table>
  );
}

function ScorecardPanel({
  tournamentId,
  entry,
  availableRounds,
  colSpan,
  isLive,
}: {
  tournamentId: string;
  entry: LeaderboardEntry;
  availableRounds: number[];
  colSpan: number;
  isLive: boolean;
}) {
  const [round, setRound] = useState<number>(availableRounds[availableRounds.length - 1] ?? 1);
  const [showLegend, setShowLegend] = useState(false);
  const { data: scorecard, isLoading } = useGolferScorecard(tournamentId, entry.golfer_id, round, isLive);

  const isPlayoff = round > 4;
  const playoffRoundCount = availableRounds.filter((r) => r > 4).length;

  // Regular rounds: always show all 18 holes; holes not yet played have null scores.
  // Use Number() to normalize hole keys: ESPN may return period as string "1" instead of int 1.
  // JavaScript Map uses strict equality, so "1" !== 1 — without Number() all lookups would miss.
  const holeMap = new Map(scorecard?.holes.map((h) => [Number(h.hole), h]) ?? []);
  const nine = (first: number): HoleScore[] =>
    Array.from({ length: 9 }, (_, i) => holeMap.get(first + i)
      ?? { hole: first + i, par: null, score: null, score_to_par: null, result: null });
  // Null until every hole of the nine is played
  const sum = (holes: HoleScore[]) =>
    holes.every((h) => h.score !== null) ? holes.reduce((s, h) => s + (h.score ?? 0), 0) : null;
  const front = nine(1);
  const back = nine(10);
  const roundDone = sum(front) !== null && sum(back) !== null;

  return (
    <tr>
      <td colSpan={colSpan} className="p-0">
        {/* On phones: as wide as the visible part of the table, and stays put when the table scrolls sideways */}
        <div className="sticky left-0 w-[calc(100vw-2.125rem)] sm:w-auto bg-gray-50 border-y border-gray-200 px-3 sm:px-5 py-3 space-y-3">
          {/* Round tabs */}
          <div className="flex items-center gap-1 flex-wrap">
            {availableRounds.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={round === r}
                onClick={() => setRound(r)}
                className={`min-h-11 px-3 text-sm font-medium rounded-lg transition-colors ${FOCUS} ${
                  round === r ? "bg-green-800 text-white" : "text-gray-700 hover:bg-gray-200"
                }`}
              >
                {r <= 4 ? <><span className="sr-only">Round {r}</span><span aria-hidden="true">R{r}</span></> : `Playoff${playoffRoundCount > 1 ? ` ${r - 4}` : ""}`}
              </button>
            ))}
            {isPlayoff && <span className="ml-1 text-sm text-gray-600">Sudden death</span>}
          </div>

          {isLoading ? (
            <div className="py-2 space-y-1.5">
              <SkeletonBlock className="h-3 w-full" />
              <SkeletonBlock className="h-3 w-3/4" />
            </div>
          ) : !scorecard || scorecard.holes.length === 0 ? (
            <p className="text-sm text-gray-600 py-2">
              {isPlayoff ? "There are no hole scores for this playoff." : "There are no hole scores for this round."}
            </p>
          ) : (
            <>
              {isPlayoff ? (
                <HolesTable
                  holes={scorecard.holes}
                  totalLabel="Total"
                  total={scorecard.total_score}
                  totalClass={stpClass(scorecard.total_score_to_par)}
                />
              ) : (
                <>
                  <div className="flex flex-wrap gap-x-8 gap-y-4">
                    <HolesTable holes={front} totalLabel="Out" total={sum(front)} />
                    <HolesTable holes={back} totalLabel="In" total={sum(back)} />
                  </div>
                  {roundDone && scorecard.total_score !== null && (
                    <p className="text-sm text-gray-900 tabular-nums">
                      Round {round}: <span className="font-semibold">{scorecard.total_score}</span>
                      {scorecard.total_score_to_par !== null && (
                        <> <span className={stpClass(scorecard.total_score_to_par)}>({fmtStp(scorecard.total_score_to_par)})</span></>
                      )}
                    </p>
                  )}
                </>
              )}

              <div>
                <button type="button" aria-expanded={showLegend} onClick={() => setShowLegend((v) => !v)} className={TEXT_LINK}>
                  {showLegend ? "Hide what the shapes mean" : "What the shapes mean"}
                </button>
                {showLegend && (
                  <div className="flex flex-wrap gap-3 pt-1">
                    {(Object.keys(RESULT_STYLES) as HoleResult[]).map((r) => (
                      <span key={r} className={`inline-flex items-center justify-center px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${shapeClass(r)}`}>
                        {RESULT_LABELS[r]}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export function TournamentDetail() {
  const { leagueId, tournamentId } = useParams<{ leagueId: string; tournamentId: string }>();
  const [expandedGolferId, setExpandedGolferId] = useState<string | null>(null);
  const [leaderboardSearch, setLeaderboardSearch] = useState("");

  useEffect(() => {
    document.title = "Tournament — League Caddie";
  }, []);

  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");

  const { data: leaderboard, isLoading, error, refetch } = useTournamentLeaderboard(tournamentId);
  // Polls sync-status every 30 s and auto-invalidates the leaderboard query when
  // last_synced_at changes, ensuring the table only refreshes after a full sync.
  useTournamentSyncStatus(tournamentId);
  const { data: myPicks, isLoading: picksLoading } = useMyPicks(leagueId!);
  const { data: myPlayoffPicks, isLoading: playoffPicksLoading } = useMyPlayoffPicks(leagueId!);

  // For scheduled tournaments the leaderboard endpoint returns 400.
  // In that case we show a tee time view using the tournament field instead.
  const isScheduledError = (error as { response?: { status?: number } } | null)?.response?.status === 400;
  const { data: field, isLoading: fieldLoading } = useTournamentField(isScheduledError ? tournamentId : undefined);
  const { data: leagueTournaments } = useLeagueTournaments(leagueId ?? "");
  const thisTournament = leagueTournaments?.find((t) => t.id === tournamentId);

  const myPick = myPicks?.find((p) => p.tournament_id === tournamentId);
  const myPickedGolferId = myPick?.golfer_id ?? null;

  // In a playoff round you have assigned golfers instead of a pick.
  const playoffPicks = myPlayoffPicks?.find((p) => p.tournament_id === tournamentId)?.picks ?? [];
  const playoffGolferIds = new Set(playoffPicks.map((p) => p.golfer_pga_tour_id));

  // Set only while this tournament is the current playoff round.
  const { data: podNow } = useMyPlayoffPod(leagueId!);
  const matchNow = usePlayoffMatch(leagueId!);
  const pod = podNow?.is_playoff_week && podNow.tournament_id === tournamentId ? podNow : undefined;
  const match = pod && matchNow;

  // A late pick needs a golfer with a tee time still to come who hasn't been used. Playoff weeks use rankings.
  const mayPickLate = leaderboard?.tournament_status === "in_progress" && !!myPicks && !myPick && !!thisTournament
    && !thisTournament.is_playoff_round && !!podNow && !podNow.is_playoff_week && !podNow.playoff_scoring_pending;
  const { data: lateField } = useTournamentField(mayPickLate ? tournamentId : undefined);
  const canPickLate = mayPickLate && !!lateField?.some((g) =>
    g.tee_time && new Date(g.tee_time) > new Date() && !myPicks.some((p) => p.golfer_id === g.id));

  // Purchase gate
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} />;
  }

  if (isLoading || picksLoading || playoffPicksLoading) {
    return <TournamentDetailSkeleton />;
  }

  if (error || !leaderboard) {
    // Scheduled tournament: leaderboard returns 400 — show tee time view instead.
    if (isScheduledError) {
      if (fieldLoading) {
        return <TournamentDetailSkeleton />;
      }

      const golferWithTeeTimes = (field ?? []).filter((g) => g.tee_time != null);
      const sorted = [...golferWithTeeTimes].sort((a, b) =>
        new Date(a.tee_time!).getTime() - new Date(b.tee_time!).getTime()
      );

      // Team events: each golfer knows their partner via partner_golfer_id.
      // Deduplicate to one entry per team so only one row is rendered per pair.
      const isTeamEvent = sorted.some((g) => g.partner_name != null);
      const displayEntries = isTeamEvent
        ? (() => {
            const seen = new Set<string>();
            return sorted.filter((g) => {
              if (seen.has(g.id)) return false;
              seen.add(g.id);
              if (g.partner_golfer_id) seen.add(g.partner_golfer_id);
              return true;
            });
          })()
        : sorted;

      // Group by (tee_time, started_on_back) so that within the same clock time,
      // hole-1 starters (no suffix) appear before hole-10 starters (* suffix).
      // Sort key: time ascending, then false < true so front nine comes first.
      const sortedForGroups = [...displayEntries].sort((a, b) => {
        const tDiff = new Date(a.tee_time!).getTime() - new Date(b.tee_time!).getTime();
        if (tDiff !== 0) return tDiff;
        return (a.started_on_back ? 1 : 0) - (b.started_on_back ? 1 : 0);
      });

      const groups: { time: string; onBack: boolean; golfers: typeof displayEntries }[] = [];
      for (const g of sortedForGroups) {
        const last = groups[groups.length - 1];
        const onBack = !!g.started_on_back;
        if (last && last.time === g.tee_time && last.onBack === onBack) {
          last.golfers.push(g);
        } else {
          groups.push({ time: g.tee_time!, onBack, golfers: [g] });
        }
      }

      const hasBackNine = displayEntries.some((g) => g.started_on_back);
      const myEntry = golferWithTeeTimes.find((g) => g.id === myPickedGolferId);
      // Tee times come out in the week of the tournament, which is when its picks are open
      const mustPick = groups.length > 0 && !myPick && thisTournament && !thisTournament.is_playoff_round && !thisTournament.all_r1_teed_off;

      return (
        <div className="space-y-6">
          <BackLink to={`/leagues/${leagueId}`} />

          {thisTournament ? (
            <Board
              tournament={<TournamentFacts tournament={thisTournament} as="h1" extra={thisTournament.is_playoff_round && "Playoff"} />}
              tone={mustPick || (pod?.is_in_playoffs && !pod.has_submitted) ? "act" : "golfer"}
              photo={myEntry && <GolferAvatar pgaTourId={myEntry.pga_tour_id} name={myEntry.name} className={PHOTO} />}
            >
              {myEntry ? (
                <Says label="Your pick" title={myEntry.name}>Tees off {fmtTeeDay(myEntry.tee_time!)}</Says>
              ) : mustPick ? (
                <Says title="Who’s your pick?">
                  <p>You can pick anyone who hasn’t teed off.</p>
                  <Link to={`/leagues/${leagueId}/pick`} className={`${STATUS.act.button} mt-5`}>Choose a golfer</Link>
                </Says>
              ) : pod && !pod.is_in_playoffs ? (
                <Says label={match} title="You’re not in this round" />
              ) : pod ? (
                <Says label={match} title={pod.has_submitted ? "Rankings saved" : "Rank your golfers"}>
                  <Link to={`/leagues/${leagueId}/pick`} className={`${pod.has_submitted ? STATUS.golfer.button : STATUS.act.button} mt-3`}>
                    {pod.has_submitted ? "Change rankings" : "Rank golfers"}
                  </Link>
                </Says>
              ) : null}
            </Board>
          ) : (
            <h1 className={PAGE_TITLE}>Tee times</h1>
          )}

          {groups.length === 0 ? (
            <div className={CARD}>
              <p className="font-semibold text-gray-900">Tee times aren’t out yet</p>
              <p className="mt-1 text-sm text-gray-600">Check back closer to the start.</p>
            </div>
          ) : (
            <div className="space-y-3 pt-2">
              <h2 className={SECTION_TITLE}>Round 1 tee times</h2>
              {hasBackNine && <p className="text-sm text-gray-600">* starts on hole 10</p>}
              <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-200">
                {groups.map(({ time, onBack, golfers }) => (
                  <div key={`${time}${onBack}`} className="flex gap-3 px-4 py-3">
                    <span className="w-20 shrink-0 pt-3.5 text-sm font-semibold text-gray-900 tabular-nums">
                      {fmtTeeTime(time, onBack)}
                    </span>
                    <div className="flex-1 min-w-0 space-y-1">
                      {golfers.map((g) => {
                        const isMyPick = myPickedGolferId !== null
                          && (g.id === myPickedGolferId || g.partner_golfer_id === myPickedGolferId);
                        const names = [{ id: g.pga_tour_id, name: g.name }];
                        if (g.partner_name && g.partner_pga_tour_id) names.push({ id: g.partner_pga_tour_id, name: g.partner_name });
                        return (
                          <div key={g.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1 text-sm text-gray-900 ${isMyPick ? `${ROW_MINE} font-bold` : ""}`}>
                            {names.map((n) => (
                              <span key={n.id} className="flex items-center gap-2">
                                <GolferAvatar pgaTourId={n.id} name={n.name} className="size-10" />
                                {n.name}
                              </span>
                            ))}
                            {!isTeamEvent && g.world_ranking != null && (
                              <span className="font-normal text-gray-600 tabular-nums">#{g.world_ranking}</span>
                            )}
                            {isMyPick && <span className="font-semibold text-green-800">Your pick</span>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <BackLink to={`/leagues/${leagueId}`} />
        <h1 className={PAGE_TITLE}>{thisTournament ? fmtTournamentName(thisTournament.name) : "Tournament"}</h1>
        <LoadError what="this leaderboard" onRetry={() => void refetch()} />
      </div>
    );
  }

  const isCompleted = leaderboard.tournament_status === "completed";
  const isTeamEvent = leaderboard.is_team_event;

  // The "current round" is the highest round number where any golfer has started
  // (thru > 0). All Today/Thru display and tie-breaking thru sorts are anchored to
  // this round so every row reflects the same round consistently.
  const currentRoundNumber = isCompleted ? 0 : currentRound(leaderboard.entries);

  // True when every golfer who has data for the current round has finished it
  // (thru=18). Used to decide whether to show next-round tee times or "F".
  const allFinishedCurrentRound = !isCompleted && currentRoundNumber > 0
    && leaderboard.entries.every((e) => {
      const rd = e.rounds.find((x) => x.round_number === currentRoundNumber);
      // Golfers with no data for this round (CUT/WD) don't block the check.
      if (!rd) return true;
      // Phantom round entries (ESPN includes empty future rounds for CUT/WD
      // players) have thru=null and score=null. Skip them — they're not real
      // participants in this round.
      if (rd.thru == null && rd.score == null) return true;
      return rd.thru === 18;
    });

  // For team events, deduplicate entries so each pair appears once.
  // Both partners share the same position/score — we keep the first occurrence
  // of each team (by sort order) and skip the partner entry when we encounter it.
  const displayEntries = (() => {
    let entries = leaderboard.entries;
    if (isTeamEvent) {
      const seen = new Set<string>();
      entries = entries.filter((e) => {
        if (seen.has(e.golfer_id)) return false;
        seen.add(e.golfer_id);
        if (e.partner_golfer_id) seen.add(e.partner_golfer_id);
        return true;
      });
    }

    // For live tournaments, sort by:
    // 1. Active players first, then CUT/MDF, then WD/DQ (mirrors backend tier logic)
    // 2. Score ascending within each tier (nulls last)
    // 3. Thru descending within the current round (more holes played ranks higher)
    // 4. Name ascending (alphabetical tiebreaker)
    if (!isCompleted) {
      // Three-tier sort matching the backend: active → CUT/MDF → WD/DQ.
      // This prevents CUT golfers from sorting by score among active players,
      // which would interleave them and produce multiple cut-line dividers.
      const sortTier = (e: typeof entries[0]): number => {
        if (e.status === "WD" || e.status === "DQ") return 2;
        if (e.status === "CUT" || e.status === "MDF") return 1;
        return 0;
      };
      const getThru = (e: typeof entries[0]): number => {
        const rd = e.rounds.find((x) => x.round_number === currentRoundNumber);
        return rd?.thru ?? -1;
      };
      const getTeeTime = (e: typeof entries[0]): number => {
        const rd = e.rounds.find((x) => x.round_number === currentRoundNumber);
        return rd?.tee_time ? new Date(rd.tee_time).getTime() : Infinity;
      };
      entries = [...entries].sort((a, b) => {
        const tierDiff = sortTier(a) - sortTier(b);
        if (tierDiff !== 0) return tierDiff;
        // Golfers with no score (haven't teed off) sort after scored golfers, by tee time.
        const aHasScore = a.total_score_to_par !== null;
        const bHasScore = b.total_score_to_par !== null;
        if (aHasScore !== bHasScore) return aHasScore ? -1 : 1;
        if (!aHasScore && !bHasScore) {
          const teeTimeDiff = getTeeTime(a) - getTeeTime(b);
          if (teeTimeDiff !== 0) return teeTimeDiff;
          return a.golfer_name.localeCompare(b.golfer_name);
        }
        if (a.total_score_to_par !== b.total_score_to_par) {
          return a.total_score_to_par! - b.total_score_to_par!;
        }
        const thruDiff = getThru(b) - getThru(a);
        if (thruDiff !== 0) return thruDiff;
        return a.golfer_name.localeCompare(b.golfer_name);
      });
    }

    // Apply search filter
    if (leaderboardSearch.trim()) {
      const q = leaderboardSearch.toLowerCase();
      entries = entries.filter(
        (e) =>
          e.golfer_name.toLowerCase().includes(q) ||
          (e.partner_name?.toLowerCase().includes(q) ?? false),
      );
    }

    return entries;
  })();

  // Detect playoff rounds using the is_playoff flag (not round_number > 4,
  // which can pick up spurious ESPN data for non-playoff entries).
  const playoffRoundNums = [
    ...new Set(
      displayEntries.flatMap((e) =>
        e.rounds.filter((r) => r.is_playoff).map((r) => r.round_number)
      )
    ),
  ].sort((a, b) => a - b);


  function isMyEntry(entry: LeaderboardEntry): boolean {
    return (myPickedGolferId !== null && (entry.golfer_id === myPickedGolferId || entry.partner_golfer_id === myPickedGolferId))
      || playoffGolferIds.has(entry.golfer_pga_tour_id) || playoffGolferIds.has(entry.partner_golfer_pga_tour_id ?? "");
  }

  // For the board: from all entries, so the search doesn't hide it, and one per team.
  const myEntries = onePerTeam(leaderboard.entries).filter(isMyEntry);

  function isWithdrawnOrCut(entry: LeaderboardEntry): boolean {
    return entry.status === "WD" || entry.status === "CUT" || entry.status === "MDF" || entry.status === "DQ";
  }

  const isLive = !isCompleted;

  // Total column count for scorecard colspan.
  const totalCols =
    3 /* Pos, Golfer, Score */ + (isLive ? 2 /* Thru, Today */ : 1 /* Earnings */) + 4 /* R1-R4 */ + playoffRoundNums.length;

  /** Your golfer, or several in a playoff week, or the leader when you have none. */
  function boardHalf(): { tone: "act" | "golfer" | "leader"; photo?: ReactNode; says: ReactNode } | null {
    const all = leaderboard!.entries;
    const [mine] = myEntries;

    if (myEntries.length > 1) {
      return {
        tone: "golfer",
        says: (
          <>
            <p className="font-semibold">{match ?? "Your golfers"}</p>
            <GolferLines
              golfers={myEntries.map((e) => ({
                pgaTourId: e.golfer_pga_tour_id,
                name: entryName(e),
                note: [scoreLine(e) ?? todayLine(e, currentRoundNumber), isCompleted && e.earnings_usd && formatPoints(e.earnings_usd, false)].filter(Boolean).join(", "),
              }))}
            />
          </>
        ),
      };
    }

    const golfer = myPick?.golfer ?? (mine && { pga_tour_id: mine.golfer_pga_tour_id, name: entryName(mine) });
    if (golfer) {
      const score = mine && scoreLine(mine);
      const points = isCompleted ? myPick?.points_earned ?? null : null;
      const multiplier = thisTournament?.effective_multiplier ?? 1;
      const photo = <GolferAvatar pgaTourId={golfer.pga_tour_id} name={golfer.name} className={PHOTO} />;
      if (points !== null) {
        return {
          tone: "golfer",
          photo,
          says: (
            <Says label={`Your pick, ${golfer.name}`} title={formatPoints(points, false)}>
              {score && <p>{score.includes(" at ") ? `Finished ${score}` : score}</p>}
              {multiplier > 1 && points > 0 && mine?.earnings_usd && (
                <p>{formatPoints(mine.earnings_usd, false)} prize money, {multiplier}× points</p>
              )}
            </Says>
          ),
        };
      }
      return {
        tone: "golfer",
        photo,
        says: (
          <Says label={score ? `Your pick, ${golfer.name}` : "Your pick"} title={score ?? golfer.name}>
            {isCompleted ? "Waiting for official prize money" : mine && (
              <>
                <p>{gapLine(mine, all)}</p>
                <p>{todayLine(mine, currentRoundNumber)}</p>
                {match && <p className="mt-2 font-semibold text-balance">{match}</p>}
              </>
            )}
          </Says>
        ),
      };
    }

    if (canPickLate) {
      return {
        tone: "act",
        says: (
          <Says title="You have no pick yet">
            <p>You can still pick anyone who hasn’t teed off.</p>
            <Link to={`/leagues/${leagueId}/pick`} className={`${STATUS.act.button} mt-5`}>Choose a golfer</Link>
          </Says>
        ),
      };
    }

    const order = leaders(all);
    if (!order) return null;
    const [first, second] = order;
    const noPick = !thisTournament?.is_playoff_round
      ? isCompleted ? "You had no pick." : "You have no pick."
      : !pod
      ? "You had no golfers in this round."
      : !pod.is_in_playoffs
      ? "You’re not in this round."
      : pod.has_submitted
      ? "Your golfers will show here once they’re assigned."
      : "You didn’t rank any golfers.";
    const gap = second ? second.total_score_to_par! - first.total_score_to_par! : 0;
    const tied = order.filter((e) => e.total_score_to_par === first.total_score_to_par).length - 1;
    return {
      tone: "leader",
      photo: !first.partner_name && <GolferAvatar pgaTourId={first.golfer_pga_tour_id} name={first.golfer_name} className={PHOTO} />,
      says: (
        <Says label={`${isCompleted ? "Winner" : "Leader"}, ${entryName(first)}`} title={fmtStp(first.total_score_to_par)}>
          {second && <p>{gap > 0 ? gapLine(first, all) : isCompleted ? "Won in a playoff" : `Tied with ${tied === 1 ? entryName(second) : `${tied} others`}`}</p>}
          <p>{noPick}</p>
        </Says>
      ),
    };
  }

  const half = boardHalf();
  const hasBackNineStarts = isLive && leaderboard.entries.some((e) => e.rounds.some((r) => r.started_on_back));

  return (
    <div className="space-y-6">
      <BackLink to={`/leagues/${leagueId}`} />

      {thisTournament ? (
        <Board
          tournament={<TournamentFacts tournament={thisTournament} as="h1" extra={[isCompleted && "Final", thisTournament.is_playoff_round && "Playoff"].filter(Boolean).join(", ")} />}
          tone={half?.tone}
          photo={half?.photo}
        >
          {half?.says}
        </Board>
      ) : (
        <h1 className={PAGE_TITLE}>{fmtTournamentName(leaderboard.tournament_name)}</h1>
      )}

      {/* Search + Leaderboard table */}
      {leaderboard.entries.length === 0 ? (
        <div className={CARD}>
          <p className="font-semibold text-gray-900">{isCompleted ? "No scores for this tournament" : "No scores yet"}</p>
          <p className="mt-1 text-sm text-gray-600">
            {isCompleted ? "We don't have its results." : "Scores will show here once play starts."}
          </p>
        </div>
      ) : (<>
        <div className="space-y-2">
          <ClearableInput
            placeholder="Search golfers…"
            aria-label="Search golfers"
            value={leaderboardSearch}
            onChange={(e) => setLeaderboardSearch(e.target.value)}
            onClear={() => setLeaderboardSearch("")}
          />
          <p className="text-sm text-gray-600">
            {leaderboard.entries.some((e) => e.rounds.some(roundStarted)) && "Select a golfer to see their scorecard."}
            {hasBackNineStarts && " * started on hole 10."}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={TABLE_HEAD}>
                <tr>
                  <th className="pl-3 sm:pl-4 pr-1 py-3 text-left font-medium">Pos</th>
                  <th className="px-2 py-3 text-left font-medium">Golfer</th>
                  <th className="px-1 sm:px-3 py-3 text-center font-medium">Score</th>
                  {isLive ? (
                    <>
                      <th className="px-1 sm:px-2 py-3 text-center font-medium">Thru</th>
                      <th className="px-1 sm:px-2 py-3 text-center font-medium">Today</th>
                    </>
                  ) : (
                    <th className="pl-1 pr-3 py-3 text-right font-medium">Earnings</th>
                  )}
                  {[1, 2, 3, 4].map((r) => (
                    <th key={r} className="px-2 py-3 text-center font-medium min-w-10">R{r}</th>
                  ))}
                  {playoffRoundNums.map((r, i) => (
                    <th key={r} className="px-2 py-3 text-center font-medium min-w-10">
                      {playoffRoundNums.length === 1 ? "PO" : `PO${i + 1}`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {displayEntries.length === 0 && (
                  <tr>
                    <td colSpan={totalCols} className="px-4 py-6 text-gray-600">No golfers match your search.</td>
                  </tr>
                )}
                {displayEntries.map((entry, idx) => {
                  const isMyPick = isMyEntry(entry);
                  const isFaded = isWithdrawnOrCut(entry);
                  const isExpanded = expandedGolferId === entry.golfer_id;

                  const availableRounds = entry.rounds
                    .filter(roundStarted)
                    .map((r) => r.round_number)
                    .sort((a, b) => a - b);

                  // Show the cut line above the first player who did not make the cut
                  const prevEntry = idx > 0 ? displayEntries[idx - 1] : null;
                  const canExpand = availableRounds.length > 0;
                  const golferNames = [{ id: entry.golfer_id, pgaTourId: entry.golfer_pga_tour_id, name: entry.golfer_name }];
                  if (isTeamEvent && entry.partner_name) {
                    golferNames.push({ id: entry.partner_golfer_id ?? "", pgaTourId: entry.partner_golfer_pga_tour_id ?? "", name: entry.partner_name });
                  }
                  // In a team event only the partner you picked gets the star.
                  const isMine = (g: (typeof golferNames)[number]) =>
                    isMyPick && (golferNames.length === 1 || g.id === myPickedGolferId || playoffGolferIds.has(g.pgaTourId));
                  const star = <span aria-hidden="true" className="text-xs text-green-600">{isTeamEvent ? "★\u00a0" : "\u00a0★"}</span>;
                  // A button when there is a scorecard to open. Its click bubbles up to the row, which does the opening.
                  const GolferCell = canExpand ? "button" : "div";
                  const showCutLine = !entry.made_cut && (prevEntry === null || prevEntry.made_cut);

                  return (
                    <React.Fragment key={entry.golfer_id}>
                      {showCutLine && (
                        <tr className="border-t border-gray-300 bg-gray-100">
                          <td colSpan={totalCols} className="px-3 sm:px-4 py-1.5 text-xs font-medium text-gray-700">Cut line</td>
                        </tr>
                      )}
                      <tr
                        onClick={() => canExpand && setExpandedGolferId((p) => p === entry.golfer_id ? null : entry.golfer_id)}
                        className={`border-t border-gray-100 transition-colors ${
                          isMyPick ? `${ROW_MINE} hover:bg-green-100` : "hover:bg-gray-50"
                        } ${canExpand ? "cursor-pointer" : ""}`}
                      >
                        {/* Position */}
                        <td className={`pl-3 sm:pl-4 pr-1 font-semibold tabular-nums ${isFaded ? "text-gray-600" : "text-gray-900"}`}>
                          {posLabel(entry)}
                        </td>

                        {/* Golfer */}
                        <td className="px-2 py-1.5">
                          <GolferCell
                            {...(canExpand && { type: "button" as const, "aria-expanded": isExpanded })}
                            className={`flex flex-col justify-center gap-1 w-full min-h-11 text-left rounded-lg ${canExpand ? `cursor-pointer ${FOCUS_INSET}` : ""}`}
                          >
                            {golferNames.map((g) => (
                              <span key={g.pgaTourId} className="flex items-center gap-2">
                                <GolferAvatar pgaTourId={g.pgaTourId} name={g.name} className="size-8 sm:size-10" />
                                {/* Fixed width on phones so Score and the column after it stay in view */}
                                <span className={`${isLive ? "w-24" : "w-24 min-[380px]:w-32"} sm:w-auto leading-tight`}>
                                  <span className={`block ${isMine(g) ? "font-bold text-green-900" : isFaded ? "font-medium text-gray-600" : "font-medium text-gray-900"}`}>
                                    {isMine(g) && isTeamEvent && star}
                                    {g.name}
                                    {isMine(g) && !isTeamEvent && star}
                                    {isMine(g) && <span className="sr-only">, your pick</span>}
                                  </span>
                                  {!isTeamEvent && entry.golfer_country && (
                                    <span className="hidden sm:block text-xs text-gray-600">{entry.golfer_country}</span>
                                  )}
                                </span>
                              </span>
                            ))}
                          </GolferCell>
                        </td>

                        {/* Score (total to par) */}
                        <td className={`px-1 sm:px-3 text-center tabular-nums ${stpClass(entry.total_score_to_par)}`}>
                          {fmtStp(entry.total_score_to_par) || "—"}
                        </td>

                        {/* Thru + Today (live), or Earnings */}
                        {isLive ? (() => {
                          // Anchor to the current round so every row reflects the same round.
                          const currentRd = entry.rounds.find((x) => x.round_number === currentRoundNumber) ?? null;
                          const notStarted = currentRd === null || (currentRd.thru === null || currentRd.thru === 0);
                          const todayStp = !notStarted ? currentRd!.score_to_par : null;
                          const nextRd = entry.rounds.find((x) => x.round_number === currentRoundNumber + 1) ?? null;
                          const thruLabel = notStarted
                            ? currentRd?.tee_time ? fmtTeeTime(currentRd.tee_time, currentRd.started_on_back) : "—"
                            : currentRd!.thru === 18
                            ? allFinishedCurrentRound && nextRd?.tee_time ? fmtTeeTime(nextRd.tee_time, nextRd.started_on_back) : "F"
                            : `${currentRd!.thru}${currentRd!.started_on_back ? "*" : ""}`;
                          return (
                            <>
                              <td className="px-1 sm:px-2 text-center tabular-nums text-gray-700">{thruLabel}</td>
                              <td className={`px-1 sm:px-2 text-center tabular-nums ${stpClass(todayStp)}`}>{fmtStp(todayStp) || "—"}</td>
                            </>
                          );
                        })() : (
                          <td className="pl-1 pr-3 text-right tabular-nums text-gray-900">{formatEarnings(entry.earnings_usd)}</td>
                        )}

                        {/* R1–R4 */}
                        {[1, 2, 3, 4].map((r) => {
                          const rd = entry.rounds.find((x) => x.round_number === r);
                          // Show the round score only if it's complete (thru=18) or
                          // the tournament is finished. Suppresses partial in-progress scores.
                          const roundComplete = isCompleted || rd?.thru === 18;
                          const hasScore = roundComplete && rd?.score_to_par !== null && rd?.score_to_par !== undefined;
                          return (
                            <td key={r} className={`px-2 text-center tabular-nums ${hasScore ? stpClass(rd!.score_to_par) : ""}`}>
                              {hasScore ? fmtStp(rd!.score_to_par) : LINE}
                            </td>
                          );
                        })}

                        {/* Playoff rounds */}
                        {playoffRoundNums.map((r) => {
                          const rd = entry.rounds.find((x) => x.round_number === r);
                          const roundComplete = isCompleted || rd?.thru === 18;
                          const hasScore = roundComplete && rd?.score_to_par !== null && rd?.score_to_par !== undefined;
                          return (
                            <td key={r} className={`px-2 text-center tabular-nums ${hasScore ? stpClass(rd!.score_to_par) : ""}`}>
                              {hasScore ? fmtStp(rd!.score_to_par) : LINE}
                            </td>
                          );
                        })}

                      </tr>

                      {/* Expanded scorecard row */}
                      {isExpanded && canExpand && (
                        <ScorecardPanel
                          tournamentId={tournamentId!}
                          entry={entry}
                          availableRounds={availableRounds}
                          colSpan={totalCols}
                          isLive={isLive}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </>)}
    </div>
  );
}
