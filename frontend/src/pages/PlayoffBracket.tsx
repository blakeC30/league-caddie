/**
 * PlayoffBracket — tournament bracket view for all league members.
 *
 * Uses absolute positioning + SVG connector lines to render a proper
 * bracket tree. Three states:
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
import { useLeague, useLeagueTournaments, useLeagueMembers, useLeaguePurchase } from "../hooks/useLeague";
import { Modal } from "../components/Modal";
import { BUTTON, BUTTON_SECONDARY, CARD, FOCUS_INSET, PAGE_TITLE, SECTION_TITLE } from "../styles";
import { fmtTournamentName, formatPoints } from "../utils";
import { tournamentsApi } from "../api/endpoints";
import type { PlayoffPodOut, PlayoffRoundOut } from "../hooks/usePlayoff";

// ---------------------------------------------------------------------------
// Layout constants
// ---------------------------------------------------------------------------

const COL_W  = 216;  // match card column width; four rounds fit the page on desktop
const CONN_W = 40;   // connector gap width between columns
const HDR_H  = 72;   // round heading height above the matches

/** Vertical px per bracket slot (one round-1 match = 1 slot): heading, rows, the "Rank your golfers" line and a gap. */
function slotHeight(membersPerMatch: number): number {
  return 100 + membersPerMatch * 44;
}

// ---------------------------------------------------------------------------
// Layout helpers
// ---------------------------------------------------------------------------

/** Center Y of match p (0-indexed) in round r (1-indexed), within the match area. */
function podCenterY(roundNum: number, podIdx: number, slotH: number): number {
  const slotsPerPod = Math.pow(2, roundNum - 1);
  return (podIdx * slotsPerPod + slotsPerPod / 2) * slotH;
}

function roundLabel(roundNumber: number, total: number): string {
  const fromEnd = total - roundNumber;
  if (fromEnd === 0) return "Championship";
  if (fromEnd === 1) return "Semifinals";
  if (fromEnd === 2) return "Quarterfinals";
  return `Round ${roundNumber}`;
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
// Connector SVG — bracket lines between adjacent columns
// ---------------------------------------------------------------------------

function ConnectorLines({
  numRounds,
  numPodsRound1,
  slotH,
}: {
  numRounds: number;
  numPodsRound1: number;
  slotH: number;
}) {
  const totalWidth = numRounds * COL_W + (numRounds - 1) * CONN_W;
  const paths: React.ReactNode[] = [];

  for (let r = 1; r < numRounds; r++) {
    const numPodsNext = Math.max(1, numPodsRound1 / Math.pow(2, r));
    const xRight = (r - 1) * (COL_W + CONN_W) + COL_W;
    const xMid   = xRight + CONN_W / 2;
    const xLeft  = xRight + CONN_W;

    for (let p = 0; p < numPodsNext; p++) {
      const y1 = podCenterY(r, 2 * p, slotH);
      const y2 = podCenterY(r, 2 * p + 1, slotH);
      const yt = podCenterY(r + 1, p, slotH);

      paths.push(
        <g key={`c${r}-${p}`} stroke="currentColor" strokeWidth="2" fill="none">
          <line x1={xRight} y1={y1} x2={xMid} y2={y1} />
          <line x1={xRight} y1={y2} x2={xMid} y2={y2} />
          <line x1={xMid}  y1={y1} x2={xMid} y2={y2} />
          <line x1={xMid}  y1={yt} x2={xLeft} y2={yt} />
        </g>
      );
    }
  }

  return (
    <svg
      className="absolute pointer-events-none text-gray-300"
      style={{ top: HDR_H, left: 0 }}
      width={totalWidth}
      height={numPodsRound1 * slotH}
      aria-hidden="true"
    >
      {paths}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Bracket grid — shared container for both live and projected views
// ---------------------------------------------------------------------------

interface BracketRoundSlot {
  roundNumber: number;
  label: string;
  status?: string;
  tournamentName?: string | null;
  pods: { position: number; node: React.ReactNode }[];
}

const ROUND_STATUS: Record<string, { label: string; className: string }> = {
  pending:   { label: "Upcoming", className: "text-gray-600" },
  drafting:  { label: "Rankings open", className: "font-medium text-amber-800" },
  locked:    { label: "Live", className: "font-medium text-green-800" },
  scoring:   { label: "Scoring", className: "text-gray-600" },
  completed: { label: "Final", className: "text-gray-600" },
};

/** Widths at which the whole bracket fits, by number of rounds. A single round always fits. */
const HIDE_SWIPE_HINT: Record<number, string> = { 2: "sm:hidden", 3: "md:hidden", 4: "lg:hidden" };

function BracketGrid({
  rounds,
  numPodsRound1,
  membersPerMatch,
}: {
  rounds: BracketRoundSlot[];
  numPodsRound1: number;
  membersPerMatch: number;
}) {
  const slotH = slotHeight(membersPerMatch);
  const numRounds = rounds.length;

  return (
    <div>
      {numRounds > 1 && (
        <p className={`mb-3 text-sm text-gray-600 ${HIDE_SWIPE_HINT[numRounds] ?? ""}`}>Swipe to see later rounds</p>
      )}
      <div className="overflow-x-auto pb-4">
        <div
          className="relative"
          style={{ width: numRounds * COL_W + (numRounds - 1) * CONN_W, height: numPodsRound1 * slotH + HDR_H }}
        >
          <ConnectorLines numRounds={numRounds} numPodsRound1={numPodsRound1} slotH={slotH} />

          {rounds.map((round, rIdx) => {
            const colX = rIdx * (COL_W + CONN_W);
            const status = round.status ? ROUND_STATUS[round.status] : undefined;

            return (
              <section key={round.roundNumber} aria-label={round.label}>
                <div className="absolute top-0 text-sm" style={{ left: colX, width: COL_W }}>
                  <h2 className="text-base font-semibold text-gray-900">{round.label}</h2>
                  {round.tournamentName && (
                    <p className="text-gray-600 truncate">{fmtTournamentName(round.tournamentName)}</p>
                  )}
                  {status && <p className={status.className}>{status.label}</p>}
                </div>

                {/* Centered on the connector line whatever the card's height */}
                {[...round.pods].sort((a, b) => a.position - b.position).map((pod, pIdx) => (
                  <div
                    key={pod.position}
                    className="absolute -translate-y-1/2"
                    style={{ left: colX, top: HDR_H + podCenterY(round.roundNumber, pIdx, slotH), width: COL_W }}
                  >
                    {pod.node}
                  </div>
                ))}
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

type SelectedPod =
  | { kind: "live"; pod: PlayoffPodOut; roundStatus: string; roundNumber: number; tournamentId: string | null; tournamentName: string | null }
  | { kind: "projected"; position: number; members: ProjectedMember[]; tournamentName: string | null }
  | { kind: "pending"; position: number; tournamentName: string | null };

const MATCH_ROW = "flex items-center gap-3 px-3 py-2.5 text-sm";

/** Seed and name, the same in the cards and in the window. */
function MemberName({ seed, name, isMe, isWinner, isOut, truncate }: {
  seed: number | null;
  name: string;
  isMe?: boolean;
  isWinner?: boolean;
  isOut?: boolean;
  truncate?: boolean;
}) {
  return (
    <>
      {seed !== null && <span className="w-5 shrink-0 text-gray-600 tabular-nums">{seed}</span>}
      <span className={`flex-1 min-w-0 ${truncate ? "truncate" : "break-words"} ${
        isWinner ? "font-semibold text-gray-900" : isOut || seed === null ? "text-gray-600" : "font-medium text-gray-900"
      }`}>
        {name}
        {isWinner && <span className="sr-only">, winner</span>}
      </span>
      {isMe && <span className="shrink-0 text-gray-600">You</span>}
    </>
  );
}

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
  const livePod      = selected.kind === "live" ? selected.pod          : null;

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

  const picksByMemberId = useMemo(() => {
    const map = new Map<number, PlayoffPodOut["picks"]>();
    if (!livePod) return map;
    for (const pick of livePod.picks) {
      const arr = map.get(pick.pod_member_id) ?? [];
      arr.push(pick);
      map.set(pick.pod_member_id, arr);
    }
    return map;
  }, [livePod]);

  if (selected.kind !== "live") {
    return (
      <Modal title={`Match ${selected.position}`} onClose={onClose}>
        {selected.tournamentName && <p className="text-sm text-gray-600">{selected.tournamentName}</p>}
        {selected.kind === "pending" ? (
          <p className="text-sm text-gray-600">The winners of the earlier matches play here.</p>
        ) : (
          <>
            <p className="text-sm text-gray-600">If the season ended today:</p>
            <ul className="border-y border-gray-200 divide-y divide-gray-200">
              {[...selected.members].sort((a, b) => a.seed - b.seed).map((m) => (
                <li key={m.seed} className={MATCH_ROW}>
                  <MemberName seed={m.user_id ? m.seed : null} name={m.display_name} isMe={!!m.user_id && m.user_id === currentUserId} />
                </li>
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
    <Modal title={`Match ${pod.bracket_position}`} onClose={onClose}>
      {tournamentName && <p className="text-sm text-gray-600">{fmtTournamentName(tournamentName)}</p>}

      <ul className="border-y border-gray-200 divide-y divide-gray-200">
        {sortedMembers.map((member) => {
          const isWinner = pod.winner_user_id === member.user_id;
          const picks = [...(picksByMemberId.get(member.id) ?? [])].sort((a, b) => a.draft_slot - b.draft_slot);

          return (
            <li key={member.user_id} className={isWinner ? "bg-green-50" : ""}>
              <div className={MATCH_ROW}>
                <MemberName
                  seed={member.seed}
                  name={member.display_name}
                  isMe={member.user_id === currentUserId}
                  isWinner={isWinner}
                  isOut={member.is_eliminated}
                />
                {isCompleted && member.total_points != null && (
                  <span className={`shrink-0 tabular-nums ${isWinner ? "font-semibold text-gray-900" : "font-medium text-gray-600"}`}>
                    {formatPoints(Math.round(member.total_points), false)}
                  </span>
                )}
              </div>

              {/* Actual picks first, then "No pick" for the empty ones */}
              {!notAssigned && Array.from({ length: expectedPicksPerMember }, (_, i) => {
                const pick = picks[i];
                const position = pick && positionMap.get(pick.golfer_id);
                return (
                  <div key={i} className="flex items-center justify-between gap-3 pl-11 pr-3 pb-2.5 text-sm">
                    <span className={pick ? "text-gray-900" : "text-red-700"}>
                      {!pick ? "No pick" : pick.partner_name ? `${pick.golfer_name} / ${pick.partner_name}` : pick.golfer_name}
                    </span>
                    <span className={`shrink-0 tabular-nums ${pick ? "text-gray-600" : "text-red-700"}`}>
                      {isCompleted && pick && pick.points_earned != null
                        ? formatPoints(Math.round(pick.points_earned), false)
                        : isCompleted && !pick && noPickPenalty != null
                        ? formatPoints(-Math.abs(Math.round(noPickPenalty)), false)
                        : needsLeaderboard && position}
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

interface MatchCardRow {
  seed: number | null;
  name: string;
  isMe?: boolean;
  isWinner?: boolean;
  isOut?: boolean;
}

function MatchCard({ position, rows, onClick, children }: {
  position: number;
  rows: MatchCardRow[];
  onClick: () => void;
  children?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className={`block w-full overflow-hidden text-left bg-white border border-gray-200 hover:border-gray-500 rounded-xl transition-colors ${FOCUS_INSET}`}
    >
      <span className="block px-3 pt-2.5 pb-1 text-sm text-gray-600">Match {position}</span>
      {rows.map((row, i) => (
        <span key={i} className={`${MATCH_ROW} ${row.isWinner ? "bg-green-50" : ""}`}>
          <MemberName {...row} truncate />
        </span>
      ))}
      {children}
    </button>
  );
}

/** Later round whose members aren't known yet. */
const WAITING_ROWS: MatchCardRow[] = Array(2).fill({ seed: null, name: "Winner of an earlier match" });

type ProjectedMember = {
  seed: number;
  user_id: string;
  display_name: string;
};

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
  const { data: bracket, isLoading: bracketLoading, error: bracketError } = useBracket(leagueId!);
  const { data: standingsData, isLoading: standingsLoading } = useStandings(leagueId!);
  const { data: leagueTournaments } = useLeagueTournaments(leagueId!);
  const { data: members } = useLeagueMembers(leagueId ?? "");
  const isManager = members?.some((m) => m.user_id === currentUser?.id && m.role === "manager") ?? false;
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");

  const { data: myPod } = useMyPlayoffPod(leagueId!);

  const [selectedPod, setSelectedPod] = useState<SelectedPod | null>(null);

  // Inside Standings the page title is already there.
  const title = !hideHeader && <h1 className={PAGE_TITLE}>Playoff bracket</h1>;

  // Purchase gate
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return (
      <div className="space-y-6">
        {title}
        <div className={`${CARD} space-y-4`}>
          <div className="space-y-1">
            <h2 className={SECTION_TITLE}>This league needs a plan</h2>
            <p className="text-sm text-gray-600">
              {isManager
                ? "Picks and standings open once the league has a plan for this season."
                : "Picks and standings open once your league manager buys a plan for this season."}
            </p>
          </div>
          {isManager && (
            <Link to={`/leagues/${leagueId}/manage`} className={BUTTON}>Go to league plan</Link>
          )}
        </div>
      </div>
    );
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
        <div role="alert" className={`${CARD} space-y-1`}>
          <h2 className={SECTION_TITLE}>The bracket didn't load</h2>
          <p className="text-sm text-gray-600">Refresh the page to try again.</p>
        </div>
      </div>
    );
  }

  const config = bracket.playoff_config;
  const { podSize, numRounds, numPodsRound1 } = bracketShape(config.playoff_size);
  const currentUserId = currentUser?.id ?? null;
  const hasSubmitted = myPod?.has_submitted ?? false;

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
              position={position}
              rows={[...matchMembers].sort((a, b) => a.seed - b.seed).map((m) => ({
                seed: m.user_id ? m.seed : null,
                name: m.display_name,
                isMe: !!m.user_id && m.user_id === currentUserId,
              }))}
              onClick={() => setSelectedPod({ kind: "projected", position, members: matchMembers, tournamentName })}
            />
          ) : (
            <MatchCard
              position={position}
              rows={WAITING_ROWS}
              onClick={() => setSelectedPod({ kind: "pending", position, tournamentName })}
            />
          ),
        };
      });

      return { roundNumber: r, label: roundLabel(r, numRounds), tournamentName, pods };
    });

    return (
      <div className="space-y-6">
        <div className="space-y-1">
          {title}
          <p className="text-sm text-gray-600">{formatLine(config)}</p>
        </div>

        <div>
          <p className="text-base font-semibold text-gray-900">If the season ended today</p>
          <p className="text-sm text-gray-600">Places are final when the playoffs begin.</p>
        </div>

        <BracketGrid rounds={rounds} numPodsRound1={numPodsRound1} membersPerMatch={podSize} />
        {matchWindow}
      </div>
    );
  }

  // ── State 3: Live seeded bracket ──────────────────────────────────────────
  const totalRounds    = bracket.rounds.length;
  const liveRound1Pods = bracket.rounds[0]?.pods.length ?? numPodsRound1;

  // Determine the playoff champion: winner of the final round's only pod.
  const finalRound  = bracket.rounds[bracket.rounds.length - 1];
  const finalPod    = finalRound?.pods[0] ?? null;
  const championId  = finalPod?.winner_user_id ?? null;
  const champion    = championId
    ? finalPod!.members.find((m) => m.user_id === championId) ?? null
    : null;

  const rounds: BracketRoundSlot[] = bracket.rounds.map((round: PlayoffRoundOut) => {
    const tournamentName = round.tournament_name ?? null;

    const pods = round.pods.length === 0
      ? Array.from({ length: Math.max(1, liveRound1Pods / Math.pow(2, round.round_number - 1)) }, (_, i) => ({
          position: i + 1,
          node: (
            <MatchCard
              position={i + 1}
              rows={WAITING_ROWS}
              onClick={() => setSelectedPod({ kind: "pending", position: i + 1, tournamentName })}
            />
          ),
        }))
      : round.pods.map((pod) => ({
          position: pod.bracket_position,
          node: (
            <MatchCard
              position={pod.bracket_position}
              rows={pod.members.map((m) => ({
                seed: m.seed,
                name: m.display_name,
                isMe: m.user_id === currentUserId,
                isWinner: m.user_id === pod.winner_user_id,
                isOut: m.is_eliminated,
              }))}
              onClick={() => setSelectedPod({
                kind: "live",
                pod,
                roundStatus: round.status,
                roundNumber: round.round_number,
                tournamentId: round.tournament_id ?? null,
                tournamentName,
              })}
            >
              {round.status === "drafting" && pod.members.some((m) => m.user_id === currentUserId) && (
                hasSubmitted ? (
                  <span className="block px-3 py-2.5 border-t border-gray-200 text-sm text-gray-600">Rankings saved</span>
                ) : (
                  <span className="block px-3 py-2.5 bg-amber-50 text-sm font-semibold text-amber-900">Rank your golfers</span>
                )
              )}
            </MatchCard>
          ),
        }));

    return {
      roundNumber: round.round_number,
      label: roundLabel(round.round_number, totalRounds),
      status: round.status,
      tournamentName,
      pods,
    };
  });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        {title}
        <p className="text-sm text-gray-600">
          {formatLine(config)}{config.status === "active" && !champion && ", in progress"}
        </p>
      </div>

      {champion && (
        <div className="bg-green-900 rounded-xl px-5 sm:px-6 py-6 text-white">
          <h2 className="text-sm font-medium text-green-100">Playoff champion</h2>
          <p className="mt-1 text-3xl font-semibold text-amber-300 break-words">{champion.display_name}</p>
          {champion.total_points != null && (
            <p className="mt-1 text-base text-green-100 tabular-nums">
              {formatPoints(Math.round(champion.total_points), false)} in the final
            </p>
          )}
        </div>
      )}

      <BracketGrid rounds={rounds} numPodsRound1={liveRound1Pods} membersPerMatch={podSize} />
      {matchWindow}
    </div>
  );
}

/** "8 members, snake draft" */
function formatLine(config: { playoff_size: number; draft_style: string }): string {
  return `${config.playoff_size} members, ${config.draft_style.replace(/_/g, " ")} draft`;
}
