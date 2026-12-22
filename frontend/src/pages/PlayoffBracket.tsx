/**
 * PlayoffBracket — tournament bracket view for all league members.
 *
 * One grid column per round. Cards sit at fixed heights inside it so the SVG
 * lines between columns meet them. Three states:
 *   1. No playoff config (404) or playoffs turned off (size 0) → empty state
 *   2. Config exists, not seeded (rounds=[]) → projected bracket from standings
 *   3. Seeded bracket → live bracket
 */

import { useEffect, useState, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "../store/authStore";
import { useBracket, useMyPlayoffPod } from "../hooks/usePlayoff";
import { PlayoffBracketSkeleton } from "../components/Skeleton";
import { useStandings } from "../hooks/usePick";
import { useLeague, useLeagueTournaments, useLeaguePurchase } from "../hooks/useLeague";
import { Modal } from "../components/Modal";
import { GolferAvatar } from "../components/GolferAvatar";
import { LoadError } from "../components/LoadError";
import { PlanRequired } from "../components/PlanRequired";
import { Trophy } from "../components/Trophy";
import { BUTTON, BUTTON_SECONDARY, CARD, PAGE_TITLE, SECTION_TITLE, STATUS } from "../styles";
import { fmtTournamentName, formatPoints, playoffFormat } from "../utils";
import { tournamentsApi } from "../api/endpoints";
import type { PlayoffPickOut } from "../api/endpoints";
import type { PlayoffPodOut, PlayoffRoundOut } from "../hooks/usePlayoff";

// ---------------------------------------------------------------------------
// Layout constants
// ---------------------------------------------------------------------------

const CONN_W = 40;      // gap between columns, filled by the connector lines
const MAX_COL_W = 480;  // a column grows to fill the page up to this
/** Four rounds just fit the page on desktop at 218. Fewer rounds have room for longer names. */
const minColumnWidth = (numRounds: number) => (numRounds > 3 ? 218 : 260);

/** Vertical px per bracket slot (one round-1 match): header, member rows, their golfers, the rankings link and a gap. */
function slotHeight(membersPerMatch: number, { picks = 0, link = false } = {}): number {
  return 40 + membersPerMatch * (49 + picks * 40) + (link ? 69 : 0) + 28;
}

// ---------------------------------------------------------------------------
// Layout helpers
// ---------------------------------------------------------------------------

/** Center Y of match p (0-indexed) in round r (1-indexed), within the match area. */
function podCenterY(roundNum: number, podIdx: number, slotH: number): number {
  const slotsPerPod = Math.pow(2, roundNum - 1);
  return (podIdx * slotsPerPod + slotsPerPod / 2) * slotH;
}

/** "Quarterfinal", "Semifinal", "Final" or "Round 1". */
function roundName(roundNumber: number, total: number): string {
  return ["Final", "Semifinal", "Quarterfinal"][total - roundNumber] ?? `Round ${roundNumber}`;
}

/** "Quarterfinal 1", "Final" or "Round 1, match 3". */
function matchTitle(roundNumber: number, total: number, position: number): string {
  const name = roundName(roundNumber, total);
  if (roundNumber === total) return name;
  return total - roundNumber > 2 ? `${name}, match ${position}` : `${name} ${position}`;
}

/** The two earlier matches whose winners meet here: "quarterfinal 1" and "quarterfinal 2". */
function feederMatches(roundNumber: number, total: number, position: number): string[] {
  return [2 * position - 1, 2 * position].map((p) => matchTitle(roundNumber - 1, total, p).toLowerCase());
}

/** Mirror of backend assign_pod(). Returns 1-indexed pod for given seed. */
function assignPod(seed: number, numPods: number): number {
  const tier = Math.floor((seed - 1) / numPods);
  const posInTier = (seed - 1) % numPods;
  const topSeed = tier % 2 === 0 ? posInTier + 1 : numPods - posInTier;

  // Standard bracket order (1, 4, 2, 3 for 4 pods), so seeds 1 and 2 can only meet in the final.
  let order = [1];
  while (order.length < numPods) {
    const pairSum = 2 * order.length + 1;
    order = order.flatMap((s) => [s, pairSum - s]);
  }
  return order.indexOf(topSeed) + 1;
}

/** Derives bracket shape from playoff_size, matching backend seed_playoff. */
function bracketShape(playoffSize: number) {
  if (playoffSize === 32) {
    // Round 1: 8 pods of 4; subsequent rounds: pods of 2
    return { podSize: 4, numRounds: 4, numPodsRound1: 8 };
  }
  // All other sizes: pods of 2, numRounds = log2(playoffSize)
  const numRounds = Math.log2(playoffSize); // 2→1, 4→2, 8→3, 16→4
  return { podSize: 2, numRounds, numPodsRound1: playoffSize / 2 };
}

// ---------------------------------------------------------------------------
// Bracket grid — shared by the live and projected views
// ---------------------------------------------------------------------------

interface BracketRoundSlot {
  roundNumber: number;
  status?: string;
  tournamentName?: string | null;
  pods: { position: number; hasWinner?: boolean; node: React.ReactNode }[];
}

const ROUND_STATUS: Record<string, { label: string; className: string }> = {
  pending:   { label: "Upcoming", className: "text-gray-600" },
  drafting:  { label: "Rankings open", className: "font-semibold text-gray-900" },
  locked:    { label: "Live", className: "font-semibold text-gray-900" },
  scoring:   { label: "Scoring", className: "text-gray-600" },
  completed: { label: "Finished", className: "text-gray-600" },
};

/** Widths at which the whole bracket fits, by number of rounds. A single round always fits. */
const HIDE_SWIPE_HINT: Record<number, string> = { 2: "sm:hidden", 3: "lg:hidden", 4: "lg:hidden" };

function BracketGrid({ rounds, numPodsRound1, slotH }: {
  rounds: BracketRoundSlot[];
  numPodsRound1: number;
  /** Height of one round-1 match and the gap below it. */
  slotH: number;
}) {
  const numRounds = rounds.length;
  const height = numPodsRound1 * slotH;
  const minCol = minColumnWidth(numRounds);
  // The headings share one height so the matches below them line up.
  const headingLines = 1 + Number(rounds.some((r) => r.tournamentName)) + Number(rounds.some((r) => r.status));

  return (
    <div>
      {numRounds > 1 && (
        <p className={`mb-3 text-sm text-gray-600 ${HIDE_SWIPE_HINT[numRounds] ?? ""}`}>Swipe to see later rounds</p>
      )}
      {/* The padding leaves room for the ring and focus outline around a card. */}
      <div className="overflow-x-auto -mx-1.5 px-1.5 pb-4">
        <div
          className={`grid ${numRounds > 3 ? "text-sm" : ""}`}
          style={{
            columnGap: CONN_W,
            gridTemplateColumns: `repeat(${numRounds}, minmax(0, 1fr))`,
            minWidth: numRounds * minCol + (numRounds - 1) * CONN_W,
            maxWidth: numRounds * MAX_COL_W + (numRounds - 1) * CONN_W,
          }}
        >
          {rounds.map((round) => {
            const r = round.roundNumber;
            const status = round.status ? ROUND_STATUS[round.status] : undefined;
            const label = numRounds - r === 1 || numRounds - r === 2 ? `${roundName(r, numRounds)}s` : roundName(r, numRounds);
            const pods = [...round.pods].sort((a, b) => a.position - b.position);

            return (
              <section key={r} aria-label={label}>
                <div className={`text-sm ${headingLines === 3 ? "h-18" : headingLines === 2 ? "h-14" : "h-10"}`}>
                  <h2 className="text-lg font-semibold text-gray-900">{label}</h2>
                  {round.tournamentName && (
                    <p className="text-gray-600 truncate">{fmtTournamentName(round.tournamentName)}</p>
                  )}
                  {status && <p className={status.className}>{status.label}</p>}
                </div>

                <div className="relative" style={{ height }}>
                  {r < numRounds && (
                    <svg className="absolute left-full top-0 pointer-events-none" width={CONN_W} height={height} aria-hidden="true">
                      {/* Green lines last, so a winner's path covers the gray one it shares. */}
                      {pods.map((pod, i) => ({ i, won: !!pod.hasWinner })).sort((a, b) => Number(a.won) - Number(b.won)).map(({ i, won }) => (
                        <path
                          key={i}
                          fill="none"
                          strokeWidth="2"
                          className={won ? "stroke-green-600" : "stroke-gray-300"}
                          d={`M0 ${podCenterY(r, i, slotH)}H${CONN_W / 2}V${podCenterY(r + 1, Math.floor(i / 2), slotH)}H${CONN_W}`}
                        />
                      ))}
                    </svg>
                  )}
                  {/* Centered on the connector line whatever the card's height */}
                  {pods.map((pod, i) => (
                    <div key={pod.position} className="absolute inset-x-0 -translate-y-1/2" style={{ top: podCenterY(r, i, slotH) }}>
                      {pod.node}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Match detail window
// ---------------------------------------------------------------------------

type SelectedPod = { title: string; tournamentName: string | null } & (
  | { kind: "live"; pod: PlayoffPodOut; roundStatus: string; roundNumber: number; tournamentId: string | null }
  | { kind: "projected"; members: ProjectedMember[] }
  | { kind: "pending"; feeders: string[] }
);

interface MatchRow {
  seed: number | null;
  name: string;
  isMe?: boolean;
  isWinner?: boolean;
  isOut?: boolean;
  points?: number | null;
}

/** Seed, name and points, the same in the cards and in the window. */
function MemberLine({ row, truncate }: { row: MatchRow; truncate?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      {row.seed !== null && <span className="w-5 shrink-0 text-sm text-gray-600 tabular-nums">{row.seed}</span>}
      <span className={`flex-1 min-w-0 flex gap-1 ${row.isWinner || (row.isMe && !row.isOut) ? "font-bold" : "font-medium"} ${row.seed === null ? "text-gray-600" : "text-gray-900"}`}>
        <span className={`min-w-0 ${truncate ? "truncate" : "break-words"}`}>{row.name}</span>
        {row.isMe && <span className="shrink-0">(you)</span>}
        {row.isWinner && <span className="sr-only">, won</span>}
      </span>
      {row.points != null && (
        <span className={`shrink-0 font-bold tabular-nums ${row.points < 0 ? "text-red-700" : "text-green-800"}`}>
          {formatPoints(Math.round(row.points), false)}
        </span>
      )}
    </span>
  );
}

const rowClass = (row: MatchRow) => `block px-3 py-3 ${row.isOut && !row.isWinner ? "bg-gray-50" : ""}`;

function PickedGolfer({ pick }: { pick: PlayoffPickOut }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-gray-700">
      <GolferAvatar pgaTourId={pick.golfer_pga_tour_id} name={pick.golfer_name} className="size-8" />
      <span className="min-w-0 break-words">{pick.partner_name ? `${pick.golfer_name} / ${pick.partner_name}` : pick.golfer_name}</span>
    </span>
  );
}

const picksOf = (pod: PlayoffPodOut, memberId: number) =>
  pod.picks.filter((p) => p.pod_member_id === memberId).sort((a, b) => a.draft_slot - b.draft_slot);

function PodModal({
  selected,
  leagueId,
  currentUserId,
  hasSubmitted,
  picksPerRound,
  noPickPenalty,
  onClose,
}: {
  selected: SelectedPod;
  leagueId: string;
  currentUserId: string | null;
  hasSubmitted: boolean;
  picksPerRound?: number[];
  noPickPenalty?: number;
  onClose: () => void;
}) {
  // Read before the early returns below (Rules of Hooks).
  const roundStatus  = selected.kind === "live" ? selected.roundStatus  : null;
  const tournamentId = selected.kind === "live" ? selected.tournamentId : null;

  const needsLeaderboard = roundStatus === "locked" || roundStatus === "scoring";
  const { data: leaderboard } = useQuery({
    queryKey: ["tournament-leaderboard", tournamentId],
    queryFn: () => tournamentsApi.leaderboard(tournamentId!),
    enabled: needsLeaderboard && !!tournamentId,
  });

  const positionMap = useMemo(() => {
    if (!leaderboard) return new Map<string, string>();
    return new Map(
      leaderboard.entries.map((e) => {
        const pos = e.finish_position != null
          ? `${e.is_tied ? "T" : ""}${e.finish_position}`
          : "—";
        const score = e.total_score_to_par != null
          ? e.total_score_to_par === 0 ? "E"
            : e.total_score_to_par > 0 ? `+${e.total_score_to_par}`
            : `${e.total_score_to_par}`
          : "—";
        return [e.golfer_id, `${pos} (${score})`];
      })
    );
  }, [leaderboard]);

  if (selected.kind !== "live") {
    return (
      <Modal title={selected.title} onClose={onClose}>
        {selected.tournamentName && <p className="text-sm text-gray-600">{selected.tournamentName}</p>}
        {selected.kind === "pending" ? (
          <p className="text-sm text-gray-600">The winners of {selected.feeders.join(" and ")} play here.</p>
        ) : (
          <>
            <p className="text-sm text-gray-600">If the season ended today:</p>
            <ul className="border-y border-gray-200 divide-y divide-gray-200">
              {projectedRows(selected.members, currentUserId).map((row, i) => (
                <li key={i} className={rowClass(row)}><MemberLine row={row} /></li>
              ))}
            </ul>
          </>
        )}
      </Modal>
    );
  }

  const { pod, tournamentName } = selected;

  const isCompleted = roundStatus === "completed";
  const isMyOpenMatch = roundStatus === "drafting" && pod.members.some((m) => m.user_id === currentUserId);
  const notAssigned = (roundStatus === "drafting" || roundStatus === "pending") && pod.picks.length === 0;
  const sortedMembers = [...pod.members].sort((a, b) => a.seed - b.seed);
  // Determine expected picks per member for this round.
  // Primary: picks_per_round config array. Fallback: max picks any member has, or 1.
  const expectedPicksPerMember = (() => {
    if (picksPerRound && picksPerRound.length > 0) {
      return picksPerRound[selected.roundNumber - 1] ?? 1;
    }
    // Fallback: infer from actual pick data (max draft_slot across all picks in this pod).
    if (pod && pod.picks.length > 0) {
      return Math.max(...pod.picks.map((p) => p.draft_slot), 1);
    }
    return 1;
  })();

  return (
    <Modal title={selected.title} onClose={onClose}>
      {tournamentName && <p className="text-sm text-gray-600">{fmtTournamentName(tournamentName)}</p>}

      <ul className="border-y border-gray-200 divide-y divide-gray-200">
        {sortedMembers.map((member) => {
          const picks = picksOf(pod, member.id);
          const row = liveRow(pod, member, currentUserId, isCompleted);

          return (
            <li key={member.user_id} className={rowClass(row)}>
              <MemberLine row={row} />

              {/* Actual picks first, then "No pick" for the empty ones */}
              {!notAssigned && Array.from({ length: expectedPicksPerMember }, (_, i) => {
                const pick = picks[i];
                return (
                  <div key={i} className="mt-2 pl-7 flex items-center justify-between gap-3 text-sm">
                    {pick ? <PickedGolfer pick={pick} /> : <span className="text-red-700">No pick</span>}
                    <span className={`shrink-0 tabular-nums ${pick ? "text-gray-600" : "text-red-700"}`}>
                      {isCompleted && pick && pick.points_earned != null
                        ? formatPoints(Math.round(pick.points_earned), false)
                        : isCompleted && !pick && noPickPenalty != null
                        ? formatPoints(-Math.abs(Math.round(noPickPenalty)), false)
                        : needsLeaderboard && pick && positionMap.get(pick.golfer_id)}
                    </span>
                  </div>
                );
              })}
            </li>
          );
        })}
      </ul>

      {notAssigned && (
        <p className="text-sm text-gray-600">
          {isMyOpenMatch && hasSubmitted && "Your rankings are saved. "}
          Golfers are assigned when the tournament starts.
        </p>
      )}
      {notAssigned && isMyOpenMatch && (
        <Link to={`/leagues/${leagueId}/pick`} className={`${hasSubmitted ? BUTTON_SECONDARY : BUTTON} w-full`}>
          {hasSubmitted ? "Change your rankings" : "Rank your golfers"}
        </Link>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Match card — every stage of a match; opens the window above
// ---------------------------------------------------------------------------

type ProjectedMember = {
  seed: number;
  user_id: string;
  display_name: string;
};

const projectedRows = (members: ProjectedMember[], currentUserId: string | null): MatchRow[] =>
  [...members].sort((a, b) => a.seed - b.seed).map((m) => ({
    seed: m.user_id ? m.seed : null,
    name: m.display_name,
    isMe: !!m.user_id && m.user_id === currentUserId,
  }));

const liveRow = (pod: PlayoffPodOut, m: PlayoffPodOut["members"][number], currentUserId: string | null, isCompleted: boolean): MatchRow => ({
  seed: m.seed,
  name: m.display_name,
  isMe: m.user_id === currentUserId,
  isWinner: m.user_id === pod.winner_user_id,
  isOut: m.is_eliminated,
  points: isCompleted ? m.total_points : null,
});

function MatchCard({ title, note, rows, picks, onClick, children }: {
  title: string;
  note?: string;
  rows: MatchRow[];
  /** Golfers for each row, when the columns are wide enough to name them. */
  picks?: PlayoffPickOut[][];
  onClick: () => void;
  /** A link below the match. It can't go inside the button. */
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`overflow-hidden rounded-xl bg-white has-[button:focus-visible]:outline-2 has-[button:focus-visible]:outline-offset-4 has-[button:focus-visible]:outline-green-900 ${
        rows.some((row) => row.isMe) ? "ring-3 ring-green-600" : "border border-gray-200"
      }`}
    >
      <button type="button" onClick={onClick} aria-haspopup="dialog" className="group block w-full text-left outline-none cursor-pointer">
        <span className="flex justify-between gap-3 bg-green-800 group-hover:bg-green-900 px-3 py-2.5 text-sm text-white transition-colors">
          <span className="font-semibold">{title}</span>
          {note && <span className="text-green-100">{note}</span>}
        </span>
        <span className="block divide-y divide-gray-200">
          {rows.map((row, i) => (
            <span key={i} className={rowClass(row)}>
              <MemberLine row={row} truncate />
              {picks?.[i]?.map((pick) => (
                <span key={pick.id} className="block mt-2 pl-7"><PickedGolfer pick={pick} /></span>
              ))}
            </span>
          ))}
        </span>
      </button>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function PlayoffBracket({ hideHeader = false }: { hideHeader?: boolean }) {
  const { leagueId }    = useParams<{ leagueId: string }>();
  const currentUser     = useAuthStore((s) => s.user);

  useEffect(() => {
    document.title = "Playoff bracket — League Caddie";
  }, []);
  const { data: league } = useLeague(leagueId!);
  const { data: bracket, isLoading: bracketLoading, error: bracketError, refetch: refetchBracket } = useBracket(leagueId!);
  const { data: standingsData, isLoading: standingsLoading, refetch: refetchStandings } = useStandings(leagueId!);
  const { data: leagueTournaments } = useLeagueTournaments(leagueId!);
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");

  const { data: myPod } = useMyPlayoffPod(leagueId!);

  const [selectedPod, setSelectedPod] = useState<SelectedPod | null>(null);

  // Inside Standings the page title is already there.
  const title = !hideHeader && <h1 className={PAGE_TITLE}>Playoff bracket</h1>;

  // Purchase gate
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} />;
  }

  if (bracketLoading || standingsLoading) {
    return <PlayoffBracketSkeleton />;
  }

  // ── State 1: No playoffs. The API answers 404 when they were never set up, and a size of 0 when turned off. ──
  const notSetUp = (bracketError as { response?: { status?: number } } | null)?.response?.status === 404;
  if (notSetUp || bracket?.playoff_config.playoff_size === 0) {
    return (
      <div className="space-y-6">
        {title}
        <div className={`${CARD} space-y-1`}>
          <h2 className={SECTION_TITLE}>This league has no playoffs set up</h2>
          <p className="text-sm text-gray-600">The highest season total wins.</p>
        </div>
      </div>
    );
  }

  if (!bracket || !standingsData) {
    return (
      <div className="space-y-6">
        {title}
        <LoadError what="the bracket" onRetry={() => { refetchBracket(); refetchStandings(); }} />
      </div>
    );
  }

  const config = bracket.playoff_config;
  const { podSize, numRounds, numPodsRound1 } = bracketShape(config.playoff_size);
  const currentUserId = currentUser?.id ?? null;
  const hasSubmitted = myPod?.has_submitted ?? false;

  const waitingMatch = (roundNumber: number, total: number, position: number, tournamentName: string | null) => {
    const title = matchTitle(roundNumber, total, position);
    const feeders = feederMatches(roundNumber, total, position);
    return (
      <MatchCard
        title={title}
        rows={feeders.map((match) => ({ seed: null, name: `Winner of ${match}` }))}
        onClick={() => setSelectedPod({ kind: "pending", title, feeders, tournamentName })}
      />
    );
  };

  const matchWindow = selectedPod && (
    <PodModal
      selected={selectedPod}
      leagueId={leagueId!}
      currentUserId={currentUserId}
      hasSubmitted={hasSubmitted}
      picksPerRound={config.picks_per_round}
      noPickPenalty={league?.no_pick_penalty}
      onClose={() => setSelectedPod(null)}
    />
  );

  // Projected playoff tournament names — last numRounds scheduled league tournaments.
  const projectedTournamentNames: (string | null)[] = (() => {
    if (!leagueTournaments) return Array(numRounds).fill(null);
    const scheduled = leagueTournaments
      .filter((t) => t.status === "scheduled")
      .sort((a, b) => a.start_date.localeCompare(b.start_date));
    const playoffTournaments = scheduled.slice(-numRounds);
    const padded: (string | null)[] = Array(numRounds).fill(null);
    playoffTournaments.forEach((t, i) => {
      padded[numRounds - playoffTournaments.length + i] = fmtTournamentName(t.name);
    });
    return padded;
  })();

  // ── State 2: Projected bracket ────────────────────────────────────────────
  if (bracket.rounds.length === 0) {
    const topMembers = standingsData.rows.slice(0, config.playoff_size);
    const podsByPosition: Record<number, ProjectedMember[]> = {};
    for (let p = 1; p <= numPodsRound1; p++) podsByPosition[p] = [];

    topMembers.forEach((row, i) => {
      const seed   = i + 1;
      const podNum = assignPod(seed, numPodsRound1);
      podsByPosition[podNum].push({ seed, user_id: row.user_id, display_name: row.display_name });
    });

    let tbdCounter = 0;
    for (let p = 1; p <= numPodsRound1; p++) {
      while (podsByPosition[p].length < podSize) {
        podsByPosition[p].push({ seed: config.playoff_size + (++tbdCounter), user_id: "", display_name: "TBD" });
      }
    }

    const rounds: BracketRoundSlot[] = Array.from({ length: numRounds }, (_, i) => {
      const r = i + 1;
      const tournamentName = projectedTournamentNames[i];

      const pods = Array.from({ length: Math.max(1, numPodsRound1 / Math.pow(2, i)) }, (_, pIdx) => {
        const position = pIdx + 1;
        const matchMembers = podsByPosition[position];
        return {
          position,
          node: r === 1 ? (
            <MatchCard
              title={matchTitle(r, numRounds, position)}
              rows={projectedRows(matchMembers, currentUserId)}
              onClick={() => setSelectedPod({ kind: "projected", title: matchTitle(r, numRounds, position), members: matchMembers, tournamentName })}
            />
          ) : waitingMatch(r, numRounds, position, tournamentName),
        };
      });

      return { roundNumber: r, tournamentName, pods };
    });

    return (
      <div className="space-y-6">
        {title && (
          <div className="space-y-1">
            {title}
            <p className="text-sm text-gray-600">{playoffFormat(config)}</p>
          </div>
        )}

        <div>
          <p className="text-base font-semibold text-gray-900">If the season ended today</p>
          <p className="text-sm text-gray-600">Places are final when the playoffs begin.</p>
        </div>

        <BracketGrid rounds={rounds} numPodsRound1={numPodsRound1} slotH={slotHeight(podSize)} />
        {matchWindow}
      </div>
    );
  }

  // ── State 3: Live seeded bracket ──────────────────────────────────────────
  const totalRounds    = bracket.rounds.length;
  const liveRound1Pods = bracket.rounds[0]?.pods.length ?? numPodsRound1;

  // Determine the playoff champion: winner of the final round's only pod.
  const finalRound  = bracket.rounds[bracket.rounds.length - 1];
  const championId  = finalRound?.pods[0]?.winner_user_id ?? null;

  /** The champion's match in each round, first round first. */
  const championPath = championId === null ? [] : bracket.rounds.flatMap((round) => {
    const members = round.pods.find((pod) => pod.winner_user_id === championId)?.members;
    const champion = members?.find((m) => m.user_id === championId);
    if (!members || !champion) return [];
    const others = members.filter((m) => m.user_id !== championId);
    return [{ roundNumber: round.round_number, champion, others, best: Math.max(...others.map((m) => m.total_points ?? 0)) }];
  });
  const finalMatch = championPath.find((match) => match.roundNumber === totalRounds);

  // With one or two rounds the columns are wide enough to name the golfers in the card.
  const showPicks = totalRounds <= 2 && bracket.rounds.some((round) => round.pods.some((pod) => pod.picks.length > 0));
  const isMyOpenPod = (round: PlayoffRoundOut, pod: PlayoffPodOut) =>
    round.status === "drafting" && pod.members.some((m) => m.user_id === currentUserId);
  const slotH = slotHeight(podSize, {
    picks: showPicks ? Math.max(...config.picks_per_round) : 0,
    link: bracket.rounds.some((round) => round.pods.some((pod) => isMyOpenPod(round, pod))),
  });

  const rounds: BracketRoundSlot[] = bracket.rounds.map((round) => {
    const tournamentName = round.tournament_name ?? null;

    const pods = round.pods.length === 0
      ? Array.from({ length: Math.max(1, liveRound1Pods / Math.pow(2, round.round_number - 1)) }, (_, i) => ({
          position: i + 1,
          node: waitingMatch(round.round_number, totalRounds, i + 1, tournamentName),
        }))
      : round.pods.map((pod) => {
          const title = matchTitle(round.round_number, totalRounds, pod.bracket_position);
          const isMine = isMyOpenPod(round, pod);
          return {
            position: pod.bracket_position,
            hasWinner: pod.winner_user_id !== null,
            node: (
              <MatchCard
                title={title}
                note={isMine && hasSubmitted ? "Rankings saved" : undefined}
                rows={pod.members.map((m) => liveRow(pod, m, currentUserId, round.status === "completed"))}
                picks={showPicks ? pod.members.map((m) => picksOf(pod, m.id)) : undefined}
                onClick={() => setSelectedPod({
                  kind: "live",
                  title,
                  pod,
                  roundStatus: round.status,
                  roundNumber: round.round_number,
                  tournamentId: round.tournament_id ?? null,
                  tournamentName,
                })}
              >
                {isMine && (
                  <div className="border-t border-gray-200 p-3">
                    <Link to={`/leagues/${leagueId}/pick`} className={`${hasSubmitted ? BUTTON_SECONDARY : BUTTON} w-full`}>
                      {hasSubmitted ? "Change your rankings" : "Rank your golfers"}
                    </Link>
                  </div>
                )}
              </MatchCard>
            ),
          };
        });

    return { roundNumber: round.round_number, status: round.status, tournamentName, pods };
  });

  return (
    <div className="space-y-6">
      {title && (
        <div className="space-y-1">
          {title}
          <p className="text-sm text-gray-600">
            {playoffFormat(config)}{config.status === "active" && !championId && ", in progress"}
          </p>
        </div>
      )}

      {finalMatch && (
        <div className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-5 sm:gap-8 rounded-xl p-5 sm:p-8 ${totalRounds > 1 ? "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" : ""} ${STATUS.golfer.panel}`}>
          <div>
            <h2 className="font-semibold">Playoff champion</h2>
            {/* Long names get a smaller size on phones so they don't break mid-word beside the trophy */}
            <p className={`mt-1 font-bold leading-none sm:text-6xl break-words ${finalMatch.champion.display_name.length > 8 ? "text-3xl" : "text-[40px]"}`}>{finalMatch.champion.display_name}</p>
            <p className="mt-3 tabular-nums">
              {finalMatch.champion.total_points != null && `${formatPoints(Math.round(finalMatch.champion.total_points), false)} in the final`}
              {finalMatch.others.length > 0 && `, beating ${finalMatch.others.map((m) => m.display_name).join(", ")}`}
            </p>
          </div>
          {totalRounds > 1 && (
            <ol className="max-md:order-last max-md:col-span-2 border-b border-green-600 text-sm">
              {championPath.filter((match) => match !== finalMatch).map(({ roundNumber, champion, others, best }) => (
                <li key={roundNumber} className="flex items-baseline justify-between gap-4 border-t border-green-600 py-2.5">
                  <span className="min-w-0 break-words">
                    <span className="font-semibold">{roundName(roundNumber, totalRounds)}</span>
                    {others.length > 0 && ` beat ${others.map((m) => m.display_name).join(", ")}`}
                  </span>
                  <span className="shrink-0 text-right font-semibold tabular-nums">
                    {others.length === 0
                      ? "Bye"
                      : champion.total_points === best
                      ? "Tied, better seed"
                      : `${formatPoints(champion.total_points === null ? null : Math.round(champion.total_points), false)} to ${formatPoints(Math.round(best), false)}`}
                  </span>
                </li>
              ))}
            </ol>
          )}
          <Trophy place={1} className="size-20 sm:size-36" />
        </div>
      )}

      <BracketGrid rounds={rounds} numPodsRound1={liveRound1Pods} slotH={slotH} />
      {matchWindow}
    </div>
  );
}
