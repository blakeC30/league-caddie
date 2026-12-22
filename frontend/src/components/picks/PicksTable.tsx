import { useState } from "react";
import { Link } from "react-router-dom";
import { SortButton, type SortDir } from "../SortButton";
import { TournamentBadgePills, TournamentBadgeDates } from "../TournamentBadge";
import { GolferAvatar } from "../GolferAvatar";
import { SkeletonBlock } from "../Skeleton";
import { BUTTON, CARD, FOCUS, FOCUS_INSET } from "../../styles";
import { fmtTournamentName, formatPoints } from "../../utils";
import type { LeagueTournamentOut, Pick, League, MyPlayoffPodOut, PlayoffTournamentPickOut } from "../../api/endpoints";

type StatusFilter = "default" | "upcoming" | "all";
type SortField = "date" | "tournament" | "golfer" | "points";

export type OtherPlayoffEntry = {
  status: string;
  picks: { id: string; pod_member_id: number; golfer_id: string; golfer_name: string; golfer_pga_tour_id: string; partner_name: string | null; partner_pga_tour_id: string | null; draft_slot: number; points_earned: number | null; created_at: string }[];
  total_points: number | null;
  is_picks_visible: boolean;
};

export interface PicksTableProps {
  leagueId: string;
  league: League | undefined;
  leagueTournaments: LeagueTournamentOut[];
  isLoading: boolean;
  isViewingSelf: boolean;
  nextTournament: LeagueTournamentOut | undefined;
  liveTournament: LeagueTournamentOut | undefined;
  hasTeeTimesForNext: boolean;
  picksByTournamentId: Map<string, Pick>;
  playoffTournamentIds: Set<string>;
  playoffPicksByTournamentId: Map<string, PlayoffTournamentPickOut>;
  otherMemberPlayoffMap: Map<string, OtherPlayoffEntry>;
  myPod: MyPlayoffPodOut | undefined;
}

export function PicksTable({
  leagueId,
  league,
  leagueTournaments,
  isLoading,
  isViewingSelf,
  nextTournament,
  liveTournament,
  hasTeeTimesForNext,
  picksByTournamentId,
  playoffTournamentIds,
  playoffPicksByTournamentId,
  otherMemberPlayoffMap,
  myPod,
}: PicksTableProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("default");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "points" ? "desc" : field === "date" ? "desc" : "asc");
    }
  }

  const historyRows = [
    ...leagueTournaments
      .filter((t) => {
        if (statusFilter === "upcoming") return t.status === "scheduled";
        if (statusFilter === "all") return true;
        return t.status !== "scheduled" || t.id === nextTournament?.id;
      })
      .map((t) => ({
        key: `t-${t.id}`,
        tournament: t,
        pick: picksByTournamentId.get(t.id) ?? null,
      })),
  ].sort((a, b) => {
    let cmp = 0;
    if (sortField === "date") {
      cmp = a.tournament.start_date.localeCompare(b.tournament.start_date);
    } else if (sortField === "tournament") {
      cmp = a.tournament.name.localeCompare(b.tournament.name);
    } else if (sortField === "golfer") {
      const aName = a.pick?.golfer.name ?? "\uFFFF";
      const bName = b.pick?.golfer.name ?? "\uFFFF";
      cmp = aName.localeCompare(bName);
    } else if (sortField === "points") {
      const penalty = league?.no_pick_penalty ?? 0;
      const noPick = (row: typeof a) =>
        !row.pick && row.tournament.status === "completed" && !row.tournament.scoring_pending ? penalty : (row.pick?.points_earned ?? 0);
      cmp = noPick(a) - noPick(b);
    }
    return sortDir === "asc" ? cmp : -cmp;
  });

  if (isLoading) {
    return (
      <div className="space-y-2">
        <div className="flex gap-1">
          <SkeletonBlock className="h-11 w-20" />
          <SkeletonBlock className="h-11 w-24" />
          <SkeletonBlock className="h-11 w-14" />
        </div>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-3 border-b border-gray-200">
            <SkeletonBlock className="h-4 w-32" />
            <SkeletonBlock className="h-4 w-24" />
            <SkeletonBlock className="h-4 w-16 ml-auto" />
          </div>
        ))}
      </div>
    );
  }

  const seasonOver = leagueTournaments.length > 0 && leagueTournaments.every((t) => t.status === "completed");

  const filterTabs = (
    <div className="flex items-center gap-1">
      {(
        [
          ["default", "Recent"],
          ["upcoming", "Upcoming"],
          ["all", "All"],
        ] as [StatusFilter, string][]
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={statusFilter === value}
          onClick={() => setStatusFilter(value)}
          className={`min-h-11 px-4 text-sm font-medium rounded-lg transition-colors ${FOCUS} ${
            statusFilter === value ? "bg-green-800 text-white" : "text-gray-700 hover:bg-gray-200"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (historyRows.length === 0) {
    return (
      <div className="space-y-2">
        {/* Keep the tabs so the user can switch back */}
        {statusFilter !== "default" && filterTabs}
        <div className={CARD}>
          {seasonOver || statusFilter === "upcoming" ? (
            <>
              <p className="font-semibold text-gray-900">{seasonOver ? "Season complete" : "Nothing coming up"}</p>
              <p className="mt-1 text-sm text-gray-600">
                {seasonOver
                  ? "Every tournament in this league has been played."
                  : "There are no more tournaments on the schedule after this one."}
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-gray-900">No picks yet</p>
              <p className="mt-1 mb-4 text-sm text-gray-600">Your picks and points will show here.</p>
              <Link to={`/leagues/${leagueId}/pick`} className={BUTTON}>
                Make pick
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {filterTabs}

      {/* Sort controls — hide Tournament/Golfer on mobile to save space */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-4">
          <SortButton label="Date" active={sortField === "date"} dir={sortDir} onClick={() => handleSort("date")} />
          <span className="hidden sm:inline">
            <SortButton label="Tournament" active={sortField === "tournament"} dir={sortDir} onClick={() => handleSort("tournament")} />
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <span className="hidden sm:inline">
            <SortButton label="Golfer" active={sortField === "golfer"} dir={sortDir} onClick={() => handleSort("golfer")} />
          </span>
          <SortButton label="Points" active={sortField === "points"} dir={sortDir} onClick={() => handleSort("points")} />
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden divide-y divide-gray-200">
        {historyRows.map(({ key, tournament, pick }) => {
          const isPlayoffTournament = playoffTournamentIds.has(tournament.id);
          const ownPlayoffData = isViewingSelf ? playoffPicksByTournamentId.get(tournament.id) : undefined;
          const otherPlayoffData = !isViewingSelf ? otherMemberPlayoffMap.get(tournament.id) : undefined;
          const playoffData = ownPlayoffData ?? otherPlayoffData;

          const playoffPickNames = isPlayoffTournament ? (playoffData?.picks.map((p) => p.partner_name ? `${p.golfer_name} / ${p.partner_name}` : p.golfer_name) ?? []) : [];
          const isClickable = isPlayoffTournament
            ? tournament.status === "in_progress" || tournament.status === "completed" || !!(playoffData || (myPod?.tournament_id === tournament.id && myPod?.is_in_playoffs))
            : tournament.status === "in_progress" || tournament.status === "completed"
              || (tournament.id === nextTournament?.id && hasTeeTimesForNext);
          const rowLinkTarget = isPlayoffTournament && tournament.status !== "scheduled"
            ? `/leagues/${leagueId}/tournaments/${tournament.id}`
            : isPlayoffTournament
            ? `/leagues/${leagueId}/standings?view=bracket`
            : `/leagues/${leagueId}/tournaments/${tournament.id}`;
          const rowLinkState = isPlayoffTournament && tournament.status !== "scheduled" && playoffPickNames.length > 0
            ? { playoffPickNames }
            : undefined;

          // When viewing another member, a pick that isn't revealed yet must say so rather than
          // "No pick", which would leak whether they have picked.
          const isPickHidden = !isViewingSelf && (
            tournament.id === nextTournament?.id ||
            (tournament.id === liveTournament?.id && !liveTournament?.all_r1_teed_off)
          );
          const rowClass = `p-4 sm:px-5 flex items-center justify-between gap-3 sm:gap-4 ${
            isClickable ? `hover:bg-gray-50 transition-colors ${FOCUS_INSET}` : ""
          }`;
          const rowContent = (
            <>
              <div className="space-y-0.5 min-w-0 flex-1">
                <p className="font-medium text-gray-900 text-sm sm:text-base first-letter:uppercase">{fmtTournamentName(tournament.name)}</p>
                <TournamentBadgePills tournament={tournament} isPlayoff={isPlayoffTournament} />
                <TournamentBadgeDates tournament={tournament} />
              </div>

              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                {isPlayoffTournament ? (() => {
                  if (!playoffData) {
                    return <p className="text-sm text-gray-600 text-right">Not in this playoff round</p>;
                  }
                  const { picks: poPicks, total_points, status: roundStatus } = playoffData;
                  const is_picks_visible = isViewingSelf ? true : (otherPlayoffData?.is_picks_visible ?? true);
                  if (roundStatus === "drafting") {
                    if (isViewingSelf) {
                      const isActiveRound = myPod?.tournament_id === tournament.id;
                      const hasSubmitted = isActiveRound ? (myPod?.has_submitted ?? false) : poPicks.length > 0;
                      return hasSubmitted ? (
                        <div className="flex items-center gap-1.5 text-green-800">
                          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                          </svg>
                          <p className="text-sm font-semibold">Rankings saved</p>
                        </div>
                      ) : (
                        <p className="text-sm font-medium text-amber-800">No rankings yet</p>
                      );
                    }
                    return <p className="text-sm font-medium text-gray-600 text-right">Picks hidden</p>;
                  }
                  if (roundStatus === "locked" && tournament.status === "in_progress") {
                    if (poPicks.length > 0) {
                      return (
                        <div className="text-right space-y-1">
                          {poPicks.map((p, i) => (
                            <div key={i} className="flex items-center gap-2 justify-end">
                              <p className="text-sm sm:text-base font-semibold text-gray-900">{p.partner_name ? `${p.golfer_name} / ${p.partner_name}` : p.golfer_name}</p>
                              {"golfer_pga_tour_id" in p && (
                                <GolferAvatar pgaTourId={p.golfer_pga_tour_id} name={p.golfer_name} className="w-6 h-6 sm:w-7 sm:h-7 shrink-0 hidden sm:block" />
                              )}
                            </div>
                          ))}
                          <p className="text-xs sm:text-sm text-gray-600">In progress</p>
                        </div>
                      );
                    }
                    if (isViewingSelf || is_picks_visible) {
                      return <p className="text-sm font-medium text-gray-600 text-right">No golfers assigned</p>;
                    }
                    return <p className="text-sm font-medium text-gray-600 text-right">Picks hidden</p>;
                  }
                  if (roundStatus === "completed" || tournament.status === "completed") {
                    if (poPicks.length > 0) {
                      return (
                        <div className="text-right space-y-1.5">
                          {poPicks.map((p, i) => (
                            <div key={i} className="flex items-center gap-2 justify-end">
                              <div className="space-y-0.5 text-right">
                                <p className="text-sm sm:text-base font-semibold text-gray-900">{p.partner_name ? `${p.golfer_name} / ${p.partner_name}` : p.golfer_name}</p>
                                <p className={`text-sm font-semibold tabular-nums ${
                                  p.points_earned === null ? "text-gray-600"
                                  : p.points_earned > 0 ? "text-green-800"
                                  : "text-red-700"
                                }`}>
                                  {formatPoints(p.points_earned)}
                                </p>
                              </div>
                              {"golfer_pga_tour_id" in p && (
                                <GolferAvatar pgaTourId={p.golfer_pga_tour_id} name={p.golfer_name} className="w-6 h-6 sm:w-7 sm:h-7 shrink-0 hidden sm:block" />
                              )}
                            </div>
                          ))}
                          {poPicks.length > 1 && (
                            <p className={`text-xs sm:text-sm font-semibold tabular-nums border-t border-gray-100 pt-1 ${
                              (total_points ?? 0) >= 0 ? "text-green-800" : "text-red-700"
                            }`}>
                              Total: {formatPoints(total_points)}
                            </p>
                          )}
                        </div>
                      );
                    }
                    return (
                      <div className="text-right space-y-0.5">
                        <p className="text-sm font-medium text-red-700">No pick</p>
                        <p className="text-base sm:text-lg font-semibold text-red-700 tabular-nums">
                          {formatPoints(total_points)}
                        </p>
                      </div>
                    );
                  }
                  return <p className="text-sm text-gray-600">Playoff round</p>;
                })() : pick ? (() => {
                  const multiplier = "effective_multiplier" in tournament
                    ? (tournament as { effective_multiplier: number }).effective_multiplier
                    : 1;
                  const displayPoints = pick.points_earned;
                  const golferStatus = pick.golfer_status;
                  const showBreakdown = multiplier > 1 && pick.earnings_usd !== null && pick.earnings_usd > 0;
                  const statusLabel = golferStatus === "CUT" ? "CUT"
                    : golferStatus === "WD" ? "WD"
                    : golferStatus === "DQ" ? "DQ"
                    : null;
                  return (
                    <>
                      <div className="text-right space-y-0.5">
                        <p className="text-sm sm:text-base font-semibold text-gray-900">{pick.golfer.name}</p>
                        <p
                          className={`text-base sm:text-lg font-semibold leading-tight ${
                            statusLabel || displayPoints === null
                              ? "text-gray-600"
                              : displayPoints > 0
                              ? "text-green-800 tabular-nums"
                              : "text-red-700 tabular-nums"
                          }`}
                        >
                          {statusLabel ?? formatPoints(displayPoints)}
                        </p>
                        {showBreakdown && (
                          <p className="text-xs sm:text-sm text-gray-600 tabular-nums leading-tight">
                            {formatPoints(pick.earnings_usd)} &middot; {multiplier}&times;
                          </p>
                        )}
                      </div>
                      <GolferAvatar
                        pgaTourId={pick.golfer.pga_tour_id}
                        name={pick.golfer.name}
                        className="w-7 h-7 sm:w-9 sm:h-9 shrink-0"
                      />
                    </>
                  );
                })() : isPickHidden ? (
                  <p className="text-sm font-medium text-gray-600 text-right">Pick hidden</p>
                ) : (
                  <div className="text-right space-y-0.5">
                    <p className={`text-sm font-medium ${tournament.status === "scheduled" ? "text-gray-600" : "text-red-700"}`}>
                      {tournament.status === "scheduled" ? "No pick yet" : "No pick"}
                    </p>
                    {tournament.status === "completed" && !tournament.scoring_pending && league?.no_pick_penalty !== undefined ? (
                      <p className="text-base sm:text-lg font-semibold text-red-700 tabular-nums">
                        {formatPoints(league.no_pick_penalty)}
                      </p>
                    ) : (
                      <p className="text-base sm:text-lg text-gray-600">&mdash;</p>
                    )}
                  </div>
                )}
                {isClickable && (
                  <svg className="w-4 h-4 text-gray-500 shrink-0" aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                )}
              </div>
            </>
          );

          return isClickable ? (
            <Link
              key={key}
              to={rowLinkTarget}
              state={rowLinkState}
              className={rowClass}
            >
              {rowContent}
            </Link>
          ) : (
            <div key={key} className={rowClass}>
              {rowContent}
            </div>
          );
        })}
      </div>
    </div>
  );
}
