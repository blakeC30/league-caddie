/**
 * Standings — full season standings, playoff bracket and who everyone picked.
 */

import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { ClearableInput } from "../components/ClearableInput";
import { useStandings } from "../hooks/usePick";
import { useLeagueMembers, useLeaguePurchase } from "../hooks/useLeague";
import { useBracket } from "../hooks/usePlayoff";
import { useAuthStore } from "../store/authStore";
import type { StandingsRow } from "../api/endpoints";
import { PlanRequired } from "../components/PlanRequired";
import { LeaderboardSkeleton } from "../components/Skeleton";
import { PlayoffBracket } from "./PlayoffBracket";
import { TournamentPicksSection } from "../components/leaderboard/TournamentPicksSection";
import { StandingsTr } from "../components/leaderboard/StandingsTr";
import { fmtTournamentName } from "../utils";
import { CARD, FOCUS, PAGE_TITLE, TABLE_HEAD, TEXT_LINK } from "../styles";

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function Standings() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const [searchParams] = useSearchParams();
  const { data: standings, isLoading, isError } = useStandings(leagueId!);

  useEffect(() => {
    document.title = "Standings — League Caddie";
  }, []);
  const { data: bracket } = useBracket(leagueId!);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const { data: members } = useLeagueMembers(leagueId!);
  const isManager = members?.some((m) => m.user_id === currentUserId && m.role === "manager") ?? false;
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");
  const [expanded, setExpanded] = useState(() => searchParams.get("expand") === "1");
  const hasPlayoffs = !!bracket;
  // Default to bracket view when the playoff is active (regular season ended).
  const playoffActive = bracket?.playoff_config?.status === "active" || bracket?.playoff_config?.status === "completed";
  const [pageView, setPageView] = useState<"standings" | "bracket">(
    () => searchParams.get("view") === "bracket" ? "bracket"
      : searchParams.get("view") === "standings" ? "standings"
      : "standings" // initial default; updated below once bracket loads
  );
  const defaultedRef = useRef(false);
  useEffect(() => {
    if (!defaultedRef.current && playoffActive && !searchParams.get("view")) {
      setPageView("bracket");
      defaultedRef.current = true;
    }
  }, [playoffActive, searchParams]);
  const totalRows = standings?.rows.length ?? 0;
  const showToggle = totalRows > 5;
  const PAGE_SIZE = 25;
  const [page, setPage] = useState(0);
  const [standingsSearch, setStandingsSearch] = useState("");
  const showStandingsSearch = totalRows > PAGE_SIZE;

  // Filter standings by search when expanded
  const filteredRows = (() => {
    if (!standings) return [];
    if (!expanded || !standingsSearch.trim()) return standings.rows;
    const q = standingsSearch.trim().toLowerCase();
    return standings.rows.filter((r) => r.display_name.toLowerCase().includes(q));
  })();

  const totalFiltered = expanded ? filteredRows.length : totalRows;
  const totalPages = Math.ceil(totalFiltered / PAGE_SIZE);

  // Compute which rows to display
  let displayedRows: StandingsRow[] = [];
  let currentUserSeparatorRow: StandingsRow | null = null;

  if (standings) {
    if (expanded) {
      const start = page * PAGE_SIZE;
      displayedRows = filteredRows.slice(start, start + PAGE_SIZE);
    } else {
      const top5 = standings.rows.slice(0, 5);
      const meInTop5 = top5.some((r) => r.user_id === currentUserId);
      displayedRows = top5;
      if (!meInTop5) {
        const myRow = standings.rows.find((r) => r.user_id === currentUserId) ?? null;
        currentUserSeparatorRow = myRow;
      }
    }
  }

  // Purchase gate
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} isManager={isManager} />;
  }

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="space-y-1">
          <h1 className={PAGE_TITLE}>{pageView === "bracket" ? "Playoff bracket" : "Standings"}</h1>
          {standings && <p className="text-sm text-gray-600">{standings.season_year} season</p>}
        </div>

        {/* Only shown when playoffs are configured */}
        {hasPlayoffs && (
          <div className="flex gap-1">
            {([["standings", "Season"], ["bracket", "Playoffs"]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={pageView === value}
                onClick={() => setPageView(value)}
                className={`min-h-11 px-4 text-sm font-medium rounded-lg transition-colors ${FOCUS} ${
                  pageView === value ? "bg-green-800 text-white" : "text-gray-700 hover:bg-gray-200"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bracket view */}
      {pageView === "bracket" && <PlayoffBracket hideHeader />}

      {/* Season standings */}
      {pageView === "standings" && isLoading ? (
        <LeaderboardSkeleton />
      ) : pageView === "standings" && isError ? (
        <div className={CARD}>
          <p className="font-semibold text-gray-900">We couldn’t load the standings</p>
          <p className="mt-1 text-sm text-gray-600">Refresh the page to try again.</p>
        </div>
      ) : pageView === "standings" && standings ? (
        <div className="space-y-3">
          {standings.scoring_pending_tournaments.length > 0 && (
            <p className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-4 py-3">
              Waiting for official prize money from {standings.scoring_pending_tournaments.map(fmtTournamentName).join(" and ")}. The standings will update after that.
            </p>
          )}
          {expanded && showStandingsSearch && (
            <ClearableInput
              placeholder="Search members…"
              aria-label="Search members"
              value={standingsSearch}
              onChange={(e) => { setStandingsSearch(e.target.value); setPage(0); }}
              onClear={() => { setStandingsSearch(""); setPage(0); }}
            />
          )}
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="min-w-full text-sm">
              <thead className={TABLE_HEAD}>
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium w-12">Pos</th>
                  <th className="px-4 py-2.5 text-left font-medium">Member</th>
                  <th className="px-4 py-2.5 text-right font-medium">Points</th>
                </tr>
              </thead>
              <tbody>
                {displayedRows.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-gray-600">
                      {standingsSearch ? "No members match your search." : "No standings yet. Points are added when a tournament’s prize money is official."}
                    </td>
                  </tr>
                ) : (
                  <>
                    {displayedRows.map((row, i) => (
                      <StandingsTr
                        key={row.user_id}
                        row={row}
                        isMe={row.user_id === currentUserId}
                        stripe={i % 2 !== 0}
                        leagueId={leagueId}
                      />
                    ))}
                    {currentUserSeparatorRow && (
                      <StandingsTr
                        key={currentUserSeparatorRow.user_id}
                        row={currentUserSeparatorRow}
                        isMe={true}
                        stripe={false}
                        borderTop="border-t-2 border-gray-300"
                        leagueId={leagueId}
                      />
                    )}
                  </>
                )}
              </tbody>
            </table>
          </div>

          {expanded && totalPages > 1 && (
            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                className={`${TEXT_LINK} px-2 disabled:opacity-40`}
              >
                Previous
              </button>
              <span className="text-sm text-gray-600 tabular-nums">
                {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalFiltered)} of {totalFiltered}{standingsSearch ? " results" : ""}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={page >= totalPages - 1}
                className={`${TEXT_LINK} px-2 disabled:opacity-40`}
              >
                Next
              </button>
            </div>
          )}

          {(expanded || showToggle) && (
            <div className="flex justify-center">
              <button type="button" onClick={() => { setExpanded(!expanded); setPage(0); }} className={TEXT_LINK}>
                {expanded ? "Show fewer" : `Show all ${totalRows} members`}
              </button>
            </div>
          )}
        </div>
      ) : null}

      {/* Pick breakdown — hidden in bracket view */}
      {pageView === "standings" && <TournamentPicksSection leagueId={leagueId!} />}
    </div>
  );
}
