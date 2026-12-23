/**
 * Standings — full season standings, playoff bracket and who everyone picked.
 */

import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ClearableInput } from "../components/ClearableInput";
import { useStandings } from "../hooks/usePick";
import { useLeaguePurchase, usePastSeasons, useSeason } from "../hooks/useLeague";
import { useBracket } from "../hooks/usePlayoff";
import { PlanRequired } from "../components/PlanRequired";
import { LeaderboardSkeleton } from "../components/Skeleton";
import { PlayoffBracket } from "./PlayoffBracket";
import { TournamentPicksSection } from "../components/leaderboard/TournamentPicksSection";
import { StandingsTable } from "../components/StandingsTable";
import { LoadError } from "../components/LoadError";
import { playoffFormat, theTournament } from "../utils";
import { FOCUS, PAGE_TITLE, TEXT_LINK } from "../styles";

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function Standings() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const [searchParams] = useSearchParams();
  const { data: standings, isLoading, isLoadingError, refetch } = useStandings(leagueId!);

  useEffect(() => {
    document.title = "Standings — League Caddie";
  }, []);
  const { data: bracket } = useBracket(leagueId!);
  const season = useSeason();
  const pastSeasons = (usePastSeasons(leagueId!).data ?? []).filter((year) => year !== season);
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
  const last = standings?.rows[0]?.last_result;
  const detail = pageView === "bracket"
    ? !!bracket?.playoff_config.playoff_size && playoffFormat(bracket.playoff_config)
    : last && `After ${theTournament(last.tournament_name)}`;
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

  const displayedRows = filteredRows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  // Purchase gate
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} />;
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="space-y-1">
          <h1 className={PAGE_TITLE}>{pageView === "bracket" ? "Playoff Bracket" : "Standings"}</h1>
          {detail && <p className="text-sm text-gray-600">{detail}</p>}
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
      ) : pageView === "standings" && isLoadingError ? (
        <LoadError what="the standings" onRetry={() => void refetch()} />
      ) : pageView === "standings" && standings ? (
        <div className="space-y-3">
          {standings.scoring_pending_tournaments.length > 0 && (
            <p className="bg-stone-100 text-gray-900 text-sm rounded-lg px-4 py-3">
              <span className="font-bold">Waiting for official prize money</span> from {standings.scoring_pending_tournaments.map(theTournament).join(" and ")}. The standings will update after that.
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
          <StandingsTable leagueId={leagueId!} rows={standings.rows} shown={expanded ? displayedRows : undefined} />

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

      {pastSeasons.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-4 text-sm text-gray-600">
          Past seasons
          {pastSeasons.map((year) => (
            <Link key={year} to={`/leagues/${leagueId}?season=${year}`} className={TEXT_LINK}>{year}</Link>
          ))}
        </p>
      )}
    </div>
  );
}
