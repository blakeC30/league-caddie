/**
 * TournamentPicksSection — tournament dropdown + pick breakdown (table/chart views)
 * + stats cards + playoff round breakdown.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useLeague, useLeagueTournaments } from "../../hooks/useLeague";
import { useTournamentPicksSummary } from "../../hooks/usePick";
import { useBracket } from "../../hooks/usePlayoff";
import { useAuthStore } from "../../store/authStore";
import { fmtTournamentName } from "../../utils";
import type { PlayoffRoundOut } from "../../api/endpoints";
import { ClearableInput } from "../ClearableInput";
import { useDropdownDirection } from "../../hooks/useDropdownDirection";
import { SkeletonBlock } from "../Skeleton";
import { StatCard } from "../StatCard";
import { SortButton, type SortDir } from "../SortButton";
import { CARD, FOCUS, INPUT, MENU, MENU_ITEM, SECTION_TITLE, TABLE_HEAD, TEXT_LINK } from "../../styles";
import { PickBarChart } from "./PickBarChart";
import { PlayoffRoundBreakdown } from "./PlayoffRoundBreakdown";

// ---------------------------------------------------------------------------
// Sorting types
// ---------------------------------------------------------------------------

type BreakdownSortField = "member" | "golfer" | "earnings";

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export interface TournamentPicksSectionProps {
  leagueId: string;
}

export function TournamentPicksSection({ leagueId }: TournamentPicksSectionProps) {
  const { data: leagueTournaments } = useLeagueTournaments(leagueId);
  const { data: league } = useLeague(leagueId);
  const { data: bracket } = useBracket(leagueId);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [selectedId, setSelectedId] = useState<string>("");
  const [view, setView] = useState<"table" | "chart">("chart");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [dropdownSearch, setDropdownSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const dropdownTriggerRef = useRef<HTMLButtonElement>(null);
  const dropdownInputRef = useRef<HTMLInputElement>(null);
  const dropDir = useDropdownDirection(dropdownRef, dropdownOpen);

  // Sort state for the breakdown table — resets when a new tournament is selected.
  const [sortField, setSortField] = useState<BreakdownSortField>("member");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [memberSearch, setMemberSearch] = useState("");
  const [breakdownPage, setBreakdownPage] = useState(0);
  const BREAKDOWN_PAGE_SIZE = 25;

  // Reset pagination when tournament changes
  useEffect(() => { setBreakdownPage(0); setMemberSearch(""); }, [selectedId]);

  // Auto-select: in-progress tournament if one exists, otherwise the most
  // recently completed tournament. Skip if the season is over (all tournaments
  // completed, none scheduled) — let the user browse manually.
  useEffect(() => {
    if (!selectedId && leagueTournaments) {
      const hasScheduled = leagueTournaments.some((t) => t.status === "scheduled");
      const live = leagueTournaments.find((t) => t.status === "in_progress");
      if (live) {
        setSelectedId(live.id);
      } else if (hasScheduled) {
        // Season still in progress — default to most recently completed
        const lastCompleted = [...leagueTournaments]
          .filter((t) => t.status === "completed")
          .sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
        if (lastCompleted) setSelectedId(lastCompleted.id);
      }
      // else: all completed, no scheduled → season over → leave empty
    }
  }, [leagueTournaments, selectedId]);

  // Reset sort and search when the selected tournament changes.
  useEffect(() => {
    setSortField("member");
    setSortDir("asc");
    setMemberSearch("");
  }, [selectedId]);

  function handleSort(field: BreakdownSortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "earnings" ? "desc" : "asc");
    }
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
        setDropdownSearch("");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (dropdownOpen) dropdownInputRef.current?.focus();
  }, [dropdownOpen]);

  // Sort: in_progress first, then completed desc — upcoming tournaments excluded
  const sorted = [...(leagueTournaments ?? [])]
    .filter((t) => t.status !== "scheduled")
    .sort((a, b) => {
      // In-progress always first, then completed most-recent-first
      if (a.status === "in_progress" && b.status !== "in_progress") return -1;
      if (b.status === "in_progress" && a.status !== "in_progress") return 1;
      return b.start_date.localeCompare(a.start_date);
    });

  const filteredTournaments = dropdownSearch
    ? sorted.filter((t) => fmtTournamentName(t.name).toLowerCase().includes(dropdownSearch.toLowerCase()))
    : sorted;

  const selectedTournament = sorted.find((t) => t.id === selectedId);

  // Map tournament_id -> PlayoffRoundOut for fast playoff detection
  const playoffRoundByTournamentId = useMemo(() => {
    const m = new Map<string, PlayoffRoundOut>();
    for (const r of bracket?.rounds ?? []) {
      if (r.tournament_id) m.set(r.tournament_id, r);
    }
    return m;
  }, [bracket]);

  const selectedPlayoffRound = selectedId ? playoffRoundByTournamentId.get(selectedId) : undefined;

  const {
    data: summary,
    isLoading,
    error,
  } = useTournamentPicksSummary(leagueId, selectedPlayoffRound ? null : (selectedId || null));

  const isCompleted = selectedTournament?.status === "completed";
  const isScheduled = selectedTournament?.status === "scheduled";
  // The API answers 403 until the last round 1 tee time has passed
  const picksHidden =
    isScheduled ||
    (selectedTournament?.status === "in_progress" &&
      (error as { response?: { status?: number } } | null)?.response?.status === 403);

  // Derived stats
  const totalPickers = summary
    ? summary.picks_by_golfer.reduce((s, g) => s + g.pick_count, 0)
    : 0;
  const topPick = summary?.picks_by_golfer[0];
  const missedCutPicks = summary?.picks_by_golfer
    .filter((g) => g.missed_cut)
    .reduce((s, g) => s + g.pick_count, 0) ?? 0;
  const multiplier = selectedTournament?.effective_multiplier ?? 1;
  const totalPoints = summary?.picks_by_golfer.reduce(
    (s, g) => s + (g.earnings_usd ?? 0) * g.pick_count * multiplier,
    0
  ) ?? 0;
  const avgPoints = totalPickers > 0 ? Math.round(totalPoints / totalPickers) : null;

  return (
    <div className={`${CARD} space-y-5`}>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className={SECTION_TITLE}>Who everyone picked</h2>
        <div
          ref={dropdownRef}
          className="relative w-full sm:w-72"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setDropdownOpen(false);
              setDropdownSearch("");
              dropdownTriggerRef.current?.focus();
            }
          }}
        >
          <button
            ref={dropdownTriggerRef}
            type="button"
            onClick={() => { setDropdownOpen((o) => !o); setDropdownSearch(""); }}
            aria-expanded={dropdownOpen}
            className={`${INPUT} flex items-center gap-2 hover:border-gray-600 transition-colors`}
          >
            <span className="flex-1 text-left truncate">
              {selectedTournament ? fmtTournamentName(selectedTournament.name) : "Select a tournament…"}
            </span>
            <svg
              className={`h-4 w-4 text-gray-600 shrink-0 transition-transform ${dropdownOpen ? "rotate-180" : ""}`}
              fill="none" stroke="currentColor" viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {dropdownOpen && (
            <div className={`${MENU} absolute right-0 w-full z-10 ${dropDir === "up" ? "bottom-full mb-1" : "top-full mt-1"}`}>
              <div className="p-2 border-b border-gray-200">
                <input
                  ref={dropdownInputRef}
                  type="text"
                  value={dropdownSearch}
                  onChange={(e) => setDropdownSearch(e.target.value)}
                  placeholder="Search…"
                  className={INPUT}
                />
              </div>
              <div className="max-h-64 overflow-y-auto">
                {filteredTournaments.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-gray-600">No results.</p>
                ) : (
                  filteredTournaments.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => { setSelectedId(t.id); setDropdownOpen(false); setDropdownSearch(""); }}
                      className={`${MENU_ITEM} ${
                        t.id === selectedId ? "bg-green-50 text-green-900 font-medium" : "hover:bg-gray-50 text-gray-900"
                      }`}
                    >
                      <span className="truncate">{fmtTournamentName(t.name)}</span>
                      <span className="flex items-center gap-2 shrink-0 text-gray-600 font-normal">
                        {playoffRoundByTournamentId.has(t.id) && (
                          <span>Playoff</span>
                        )}
                        <span className={t.status === "in_progress" ? "font-semibold text-green-800" : ""}>
                          {t.status === "in_progress" ? "Live" : t.status === "completed" ? "Final" : "Upcoming"}
                        </span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {!selectedId && (
        <p className="text-sm text-gray-600">Select a tournament to see who everyone picked.</p>
      )}

      {selectedId && picksHidden && (
        <div className="space-y-1">
          <p className="text-sm font-semibold text-gray-900">Picks are hidden for now</p>
          <p className="text-sm text-gray-600">You’ll see everyone’s once the whole field has teed off.</p>
        </div>
      )}

      {selectedId && isLoading && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="space-y-2">
                <SkeletonBlock className="h-3 w-20" />
                <SkeletonBlock className="h-6 w-14" />
                <SkeletonBlock className="h-3 w-24" />
              </div>
            ))}
          </div>
          <SkeletonBlock className="h-11 w-36" />
          <div className="space-y-2">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-2">
                <SkeletonBlock className="h-4 w-28" />
                <SkeletonBlock className="h-4 w-8 ml-auto" />
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedId && !picksHidden && !isLoading && !selectedPlayoffRound && error && (
        <p className="text-sm text-gray-600">We couldn’t load the picks for this tournament. Refresh the page to try again.</p>
      )}

      {/* Playoff round breakdown — replaces stats/chart for playoff tournaments */}
      {selectedPlayoffRound && (
        <PlayoffRoundBreakdown round={selectedPlayoffRound} />
      )}

      {summary && !isScheduled && !selectedPlayoffRound && (
        <div className="space-y-5">
          {/* Stats row */}
          <div className={`grid grid-cols-2 gap-x-4 gap-y-5 ${
            isCompleted && missedCutPicks > 0 ? "sm:grid-cols-4" :
            isCompleted || missedCutPicks > 0 ? "sm:grid-cols-3" :
            "sm:grid-cols-2"
          }`}>
            <StatCard
              label="Picks made"
              value={`${totalPickers} of ${summary.member_count}`}
            />
            {missedCutPicks > 0 && (
              <StatCard
                label="Missed cuts"
                value={`${missedCutPicks} of ${totalPickers}`}
              />
            )}
            {topPick && (
              <StatCard
                label="Most picked"
                value={topPick.golfer_name.split(" ").pop()!}
                sub={`${topPick.pick_count} pick${topPick.pick_count !== 1 ? "s" : ""}`}
              />
            )}
            {isCompleted && (
              <StatCard
                label="Average"
                value={avgPoints !== null ? `$${avgPoints.toLocaleString()}` : "—"}
                sub="per pick"
              />
            )}
          </div>

          {/* View toggle */}
          <div className="flex gap-1">
            <button
              onClick={() => setView("chart")}
              aria-pressed={view === "chart"}
              className={`min-h-11 px-4 text-sm font-medium rounded-lg transition-colors ${FOCUS} ${
                view === "chart" ? "bg-green-800 text-white" : "text-gray-700 hover:bg-gray-100"
              }`}
            >
              Chart
            </button>
            <button
              onClick={() => setView("table")}
              aria-pressed={view === "table"}
              className={`min-h-11 px-4 text-sm font-medium rounded-lg transition-colors ${FOCUS} ${
                view === "table" ? "bg-green-800 text-white" : "text-gray-700 hover:bg-gray-100"
              }`}
            >
              Table
            </button>
          </div>

          {/* Table view */}
          {view === "table" && (() => {
            // Flatten picks_by_golfer into one row per picker, sorted by points desc
            // (nulls / no-picks at the bottom).
            type PickRow = {
              userId: string;
              displayName: string;
              golferName: string | null;
              earningsUsd: number | null;
              pointsEarned: number | null;
            };

            const multiplier = selectedTournament?.effective_multiplier ?? 1.0;
            const showMultiplier = multiplier !== 1.0;

            const pickRows: PickRow[] = summary.picks_by_golfer.flatMap((g) =>
              g.pickers.map((p) => ({
                userId: p.user_id,
                displayName: p.display_name,
                golferName: g.golfer_name,
                earningsUsd: g.earnings_usd,
                pointsEarned: p.points_earned,
              }))
            );

            const noPickPenalty = league?.no_pick_penalty ?? 0;
            const noPickRows: PickRow[] = summary.no_pick_members.map((m) => ({
              userId: m.user_id,
              displayName: m.display_name,
              golferName: null,
              earningsUsd: noPickPenalty || null,
              pointsEarned: noPickPenalty || null, // stored negative, so these rows sort below every pick
            }));

            const allRows = [...pickRows, ...noPickRows];

            // Sort all rows (picks + no-picks) together.
            // For earnings sort: no-pick rows sink to the bottom; for member/golfer: fully alphabetical.
            allRows.sort((a, b) => {
              let cmp = 0;
              if (sortField === "member") {
                cmp = a.displayName.localeCompare(b.displayName);
              } else if (sortField === "golfer") {
                // No-pick rows (null golfer) sink to bottom when sorting by golfer
                if (a.golferName === null && b.golferName === null) cmp = a.displayName.localeCompare(b.displayName);
                else if (a.golferName === null) cmp = 1;
                else if (b.golferName === null) cmp = -1;
                else cmp = a.golferName.localeCompare(b.golferName);
              } else if (sortField === "earnings") {
                // No-pick rows sink to bottom when sorting by earnings
                if (a.pointsEarned === null && b.pointsEarned === null) cmp = a.displayName.localeCompare(b.displayName);
                else if (a.pointsEarned === null) cmp = 1;
                else if (b.pointsEarned === null) cmp = -1;
                else cmp = a.pointsEarned - b.pointsEarned;
              }
              return sortDir === "asc" ? cmp : -cmp;
            });

            function renderEarningsCell(row: PickRow) {
              if (!isCompleted) return <span className="text-gray-600">&mdash;</span>;
              if (row.pointsEarned === null) return <span className="text-gray-600">&mdash;</span>;

              // No-pick penalty row: show negative value in red
              if (row.golferName === null) {
                return (
                  <span className="text-red-700 font-semibold">
                    {`-$${Math.abs(Math.round(row.pointsEarned)).toLocaleString()}`}
                  </span>
                );
              }

              if (showMultiplier && row.earningsUsd !== null) {
                return (
                  <div>
                    <span className="text-gray-900 font-semibold">
                      {`$${Math.round(row.earningsUsd).toLocaleString()}`}
                    </span>
                    <br />
                    <span className="text-green-800 text-xs font-medium whitespace-nowrap">
                      {`$${Math.round(row.pointsEarned).toLocaleString()} points`}
                    </span>
                  </div>
                );
              }

              return (
                <span className="text-gray-900 font-semibold">
                  {`$${Math.round(row.pointsEarned).toLocaleString()}`}
                </span>
              );
            }

            const filteredRows = memberSearch.trim()
              ? allRows.filter((r) => r.displayName.toLowerCase().includes(memberSearch.toLowerCase()))
              : allRows;

            const breakdownTotalPages = Math.ceil(filteredRows.length / BREAKDOWN_PAGE_SIZE);
            const visibleRows = filteredRows.slice(
              breakdownPage * BREAKDOWN_PAGE_SIZE,
              (breakdownPage + 1) * BREAKDOWN_PAGE_SIZE,
            );

            return (
              <div className="rounded-xl border border-gray-200 overflow-hidden">
                {/* Member search — shown when there are enough members */}
                {allRows.length > BREAKDOWN_PAGE_SIZE && (
                <div className="p-2 border-b border-gray-200 bg-white">
                  <ClearableInput
                    value={memberSearch}
                    onChange={(e) => { setMemberSearch(e.target.value); setBreakdownPage(0); }}
                    onClear={() => { setMemberSearch(""); setBreakdownPage(0); }}
                    placeholder="Search members…"
                  />
                </div>
                )}
                <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className={TABLE_HEAD}>
                    <tr>
                      <th className="px-2.5 sm:px-4 text-left">
                        <SortButton
                          label="Member"
                          onGreen
                          active={sortField === "member"}
                          dir={sortDir}
                          onClick={() => handleSort("member")}
                        />
                      </th>
                      <th className="px-2.5 sm:px-4 text-left">
                        <SortButton
                          label="Golfer"
                          onGreen
                          active={sortField === "golfer"}
                          dir={sortDir}
                          onClick={() => handleSort("golfer")}
                        />
                      </th>
                      <th className="px-2.5 sm:px-4 py-1 text-right">
                        <SortButton
                          label={showMultiplier ? `Prize money, ${multiplier}× points` : "Prize money"}
                          onGreen
                          active={sortField === "earnings"}
                          dir={sortDir}
                          onClick={() => handleSort("earnings")}
                          align="right"
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {allRows.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-2.5 sm:px-4 py-6 text-gray-600">
                          Nobody made a pick for this tournament.
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((row, i) => {
                        const isNoPick = row.golferName === null;
                        return (
                          <tr
                            key={row.userId}
                            className={`border-t border-gray-100 ${
                              isNoPick
                                ? "bg-red-50"
                                : i % 2 === 0
                                ? "bg-white"
                                : "bg-gray-50"
                            }`}
                          >
                            <td className="px-2.5 sm:px-4 py-3 font-medium text-gray-900">
                              {row.displayName}
                            </td>
                            <td className="px-2.5 sm:px-4 py-3 text-gray-600">
                              {isNoPick ? (
                                <span className="text-red-700">No pick</span>
                              ) : (
                                row.golferName
                              )}
                            </td>
                            <td className="px-2.5 sm:px-4 py-3 text-right tabular-nums">
                              {renderEarningsCell(row)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
              {breakdownTotalPages > 1 && (
                <div className="flex items-center justify-center gap-3 px-4 py-2 border-t border-gray-100 bg-white">
                    <button
                      type="button"
                      onClick={() => setBreakdownPage((p) => Math.max(0, p - 1))}
                      disabled={breakdownPage === 0}
                      className={`${TEXT_LINK} px-2 disabled:opacity-40 disabled:cursor-not-allowed`}
                    >
                      Previous
                    </button>
                    <span className="text-sm text-gray-600 tabular-nums">
                      {breakdownPage * BREAKDOWN_PAGE_SIZE + 1}–{Math.min((breakdownPage + 1) * BREAKDOWN_PAGE_SIZE, filteredRows.length)} of {filteredRows.length}{memberSearch ? " results" : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBreakdownPage((p) => Math.min(breakdownTotalPages - 1, p + 1))}
                      disabled={breakdownPage >= breakdownTotalPages - 1}
                      className={`${TEXT_LINK} px-2 disabled:opacity-40 disabled:cursor-not-allowed`}
                    >
                      Next
                    </button>
                </div>
              )}
            </div>
            );
          })()}

          {/* Chart view */}
          {view === "chart" && (
            <div>
              {summary.picks_by_golfer.length === 0 ? (
                <p className="text-sm text-gray-600">Nobody made a pick for this tournament.</p>
              ) : (
                <PickBarChart
                  groups={summary.picks_by_golfer}
                  noPickMembers={summary.no_pick_members.map((m) => m.display_name)}
                  isCompleted={isCompleted}
                  myGolferName={
                    summary.picks_by_golfer.find((g) =>
                      g.pickers.some((p) => p.user_id === currentUserId)
                    )?.golfer_name ?? null
                  }
                  effectiveMultiplier={selectedTournament?.effective_multiplier}
                  totalMembers={summary.member_count}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
