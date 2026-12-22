/**
 * Dashboard — per-league home page.
 *
 * Shows: current/upcoming tournament, the user's pick for it, and a
 * standings preview (top 5). If the current user is outside the top 5 they
 * are always shown beneath a visual separator so they can see their own rank.
 */

import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useLeague, useLeagueTournaments, useLeagueMembers, useLeaguePurchase } from "../hooks/useLeague";
import { fmtTournamentName, formatDate, formatPurse } from "../utils";
import { useMyPicks, useStandings, useTournaments } from "../hooks/usePick";
import { useAuthStore } from "../store/authStore";
import { GolferAvatar } from "../components/GolferAvatar";
import { useBracket, usePlayoffConfig, useMyPlayoffPod, useMyPlayoffPicks } from "../hooks/usePlayoff";
import { DashboardSkeleton, SkeletonStandingsTable } from "../components/Skeleton";
import type { LeagueTournamentOut } from "../api/endpoints";
import { StandingsTr } from "../components/leaderboard/StandingsTr";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800";
const FOCUS_ON_GREEN = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const BOARD_BUTTON = `inline-flex items-center justify-center min-h-11 px-4 text-sm font-semibold text-green-900 bg-white hover:bg-green-100 rounded-lg transition-colors ${FOCUS_ON_GREEN}`;
const TEXT_LINK = `inline-flex items-center min-h-11 text-sm font-medium text-green-800 underline-offset-4 hover:underline rounded-lg ${FOCUS}`;

const ICONS = {
  check: "m4.5 12.75 6 6 9-13.5",
  alert: "M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z",
  lock: "M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z",
  clock: "M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
};

function Icon({ name, className }: { name: keyof typeof ICONS; className: string }) {
  return (
    <svg className={`flex-shrink-0 ${className}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={ICONS[name]} />
    </svg>
  );
}

/** Top of the tournament panel: status, name, dates, purse and multiplier. */
function TournamentHeading({ tournament, isPlayoffWeek }: { tournament: LeagueTournamentOut; isPlayoffWeek?: boolean }) {
  const multiplier = tournament.effective_multiplier;
  return (
    <div className="space-y-1 min-w-0">
      {tournament.status === "in_progress" ? (
        <p className="flex items-center gap-2 text-sm font-medium text-white">
          <span className="w-2 h-2 rounded-full bg-green-300" aria-hidden="true" />
          Live
        </p>
      ) : (
        <p className="text-sm font-medium text-green-100">Up next</p>
      )}
      <h2 className="text-lg font-semibold text-white leading-snug">{fmtTournamentName(tournament.name)}</h2>
      <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-sm text-green-100 tabular-nums">
        <span>{formatDate(tournament.start_date)}–{formatDate(tournament.end_date)}</span>
        {formatPurse(tournament.purse_usd) && <span>{formatPurse(tournament.purse_usd)} purse</span>}
        {multiplier > 1 && (
          <span className={multiplier >= 2 ? "font-semibold text-amber-300" : ""}>{multiplier}× points</span>
        )}
        {isPlayoffWeek && <span>Playoff</span>}
      </div>
    </div>
  );
}

/** Pick state shown in the tournament panel when there is no golfer photo to show. */
function PickStatus({ icon, label, title, detail, warn = false }: {
  icon?: keyof typeof ICONS;
  label?: string;
  title: string;
  detail?: string;
  warn?: boolean;
}) {
  const color = warn ? "text-amber-300" : "text-white";
  return (
    <div className="flex items-center gap-3 min-w-0">
      {icon && <Icon name={icon} className={`w-6 h-6 ${color}`} />}
      <div className="min-w-0">
        {label && <p className="text-sm text-green-100">{label}</p>}
        <p className={`text-xl sm:text-2xl font-semibold leading-tight ${color}`}>{title}</p>
        {detail && <p className="mt-1 text-sm text-green-100">{detail}</p>}
      </div>
    </div>
  );
}

export function Dashboard() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const { data: league } = useLeague(leagueId!);

  useEffect(() => {
    document.title = league ? `${league.name} — League Caddie` : "League Caddie";
  }, [league]);

  const { data: tournaments, isLoading: tournamentsLoading } = useLeagueTournaments(leagueId!);
  const { data: globalScheduled } = useTournaments("scheduled");
  const { data: globalInProgress } = useTournaments("in_progress");
  const { data: allGlobalTournaments } = useTournaments();
  const { data: myPicks } = useMyPicks(leagueId!);
  const { data: standings } = useStandings(leagueId!);
  const { data: playoffConfig } = usePlayoffConfig(leagueId!);
  const { data: bracket } = useBracket(leagueId!);
  const { data: myPod } = useMyPlayoffPod(leagueId!);
  const { data: myPlayoffPicks } = useMyPlayoffPicks(leagueId!);
  const currentUserId = useAuthStore((s) => s.user?.id);
  const { data: members } = useLeagueMembers(leagueId!);
  const isManager = members?.some((m) => m.user_id === currentUserId && m.role === "manager") ?? false;
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");
  const hasPlayoff = playoffConfig && playoffConfig.playoff_size > 0;
  // Only show the playoff button after the bracket is seeded (regular season complete + earnings published).
  const playoffSeeded = hasPlayoff && bracket && bracket.rounds.length > 0;

  // Show skeleton while core data is loading (prevents empty state flash on lazy load)
  if (tournamentsLoading || !league) {
    return <DashboardSkeleton />;
  }

  // Purchase gate — show before main content if no League Plan
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 py-16 text-center">
        <Icon name="lock" className="w-8 h-8 mb-4 text-amber-700" />
        <h2 className="text-2xl font-semibold text-gray-900 mb-3">League Plan required</h2>
        <p className="text-gray-600 max-w-sm mb-8">
          {isManager
            ? "This league needs an active League Plan to access features. Purchase one to get started."
            : "Your league manager needs to purchase a League Plan to unlock all features."}
        </p>
        {isManager ? (
          <Link
            to={`/leagues/${leagueId}/manage`}
            className={`inline-flex items-center min-h-11 bg-green-800 hover:bg-green-900 text-white font-semibold px-6 rounded-lg transition-colors ${FOCUS}`}
          >
            Manage &amp; purchase
          </Link>
        ) : (
          <p className="text-sm text-gray-600">Contact your league manager to activate this league.</p>
        )}
      </div>
    );
  }

  // The "active" tournament is any in_progress one, or the nearest upcoming scheduled
  // one (smallest start_date in the future). The backend returns DESC order, so we
  // sort ASC here to find the soonest scheduled tournament, not the furthest.
  const nearestScheduled = tournaments
    ?.filter((t) => t.status === "scheduled")
    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];

  const active =
    tournaments?.find((t) => t.status === "in_progress") ?? nearestScheduled;

  const myPickForActive = myPicks?.find((p) => p.tournament_id === active?.id);

  // Pick window is open when the active tournament is in_progress (always current),
  // or when it's the globally-next scheduled PGA tournament. If the league's next
  // tournament is further out (a PGA event was skipped), picks stay closed until
  // that skipped event completes and earnings publish.
  const globallyNextStartDate = globalScheduled
    ?.slice()
    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0]?.start_date ?? null;
  // Only a prior-week in-progress tournament blocks the pick window.
  // Concurrent events sharing the same start_date must not block each other.
  const hasBlockingInProgress = (globalInProgress ?? []).some(
    (t) => active?.start_date !== undefined && t.start_date < active.start_date
  );
  const pickWindowOpen =
    active?.status === "in_progress" ||
    (!hasBlockingInProgress && globalScheduled !== undefined && active?.start_date === globallyNextStartDate);

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-semibold text-gray-900 break-words">{league?.name ?? "…"}</h1>

      {/* Current tournament board */}
      {active ? (
        <div className="bg-green-900 rounded-xl overflow-hidden text-white">
          {/* Heading — links to tournament detail when live */}
          {active.status === "in_progress" ? (
            <Link
              to={`/leagues/${leagueId}/tournaments/${active.id}`}
              className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 hover:bg-green-800 transition-colors rounded-t-xl focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
            >
              <TournamentHeading tournament={active} isPlayoffWeek={myPod?.is_playoff_week} />
              <span className="flex items-center gap-1 flex-shrink-0 text-sm text-green-100">
                <span className="hidden sm:inline">View leaderboard</span>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              </span>
            </Link>
          ) : (
            <div className="px-5 sm:px-6 py-4">
              <TournamentHeading tournament={active} isPlayoffWeek={myPod?.is_playoff_week} />
            </div>
          )}

          {/* Pick status — the focus of the board */}
          <div className="border-t border-white/25 px-5 sm:px-6 py-6 sm:py-8 flex items-center justify-between gap-4 flex-wrap">
            {(() => {
              // Playoff week cases
              if (myPod?.is_playoff_week) {
                if (myPod.is_in_playoffs) {
                  const tournamentStarted = active?.status === "in_progress" || active?.status === "completed";
                  if (!tournamentStarted && (myPod.round_status === "drafting" || myPod.round_status === "pending")) {
                    return (
                      <>
                        {myPod.has_submitted ? (
                          <PickStatus icon="check" label="Playoff picks" title="Rankings submitted" />
                        ) : (
                          <PickStatus icon="alert" title="No picks yet" warn />
                        )}
                        <Link to={`/leagues/${leagueId}/pick`} className={BOARD_BUTTON}>
                          {myPod.has_submitted ? "Update" : "Submit picks"}
                        </Link>
                      </>
                    );
                  }
                  if (myPod.round_status === "locked") {
                    const resolvedPicks = myPod.tournament_id
                      ? (myPlayoffPicks ?? []).find((p) => p.tournament_id === myPod.tournament_id)?.picks ?? []
                      : [];
                    return (
                      <PickStatus
                        icon="lock"
                        label="Playoff picks, locked"
                        title={resolvedPicks.length > 0 ? resolvedPicks.map((p) => p.golfer_name).join(", ") : "Picks submitted"}
                      />
                    );
                  }
                }
                // In playoff week but not in playoffs
                return <PickStatus title="Playoff week" />;
              }

              // Playoff scoring pending — bracket can't be seeded yet
              if (myPod?.playoff_scoring_pending) {
                return (
                  <PickStatus
                    icon="clock"
                    title="Scoring in progress"
                    detail={
                      myPod.scoring_pending_tournament_name
                        ? `Waiting for ${myPod.scoring_pending_tournament_name} earnings to be finalized`
                        : "Waiting for tournament earnings to be finalized"
                    }
                    warn
                  />
                );
              }

              // Regular week
              if (myPickForActive) {
                return (
                  <>
                    <div className="flex flex-1 basis-48 items-center gap-4 min-w-0">
                      <GolferAvatar
                        pgaTourId={myPickForActive.golfer.pga_tour_id}
                        name={myPickForActive.golfer.name}
                        className="w-16 h-16 ring-1 ring-white/40"
                      />
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 text-sm text-green-100">
                          <Icon name="check" className="w-4 h-4" />
                          Your pick
                        </p>
                        <p className="text-2xl sm:text-3xl font-semibold leading-tight text-white">{myPickForActive.golfer.name}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {myPickForActive.points_earned !== null ? (
                        <span className="text-2xl font-semibold text-white tabular-nums">
                          ${Math.round(myPickForActive.points_earned).toLocaleString()}
                        </span>
                      ) : !myPickForActive.is_locked && pickWindowOpen ? (
                        <Link
                          to={`/leagues/${leagueId}/pick`}
                          className={`inline-flex items-center justify-center min-h-11 px-4 text-sm font-semibold text-white border border-white/50 hover:bg-green-800 rounded-lg transition-colors ${FOCUS_ON_GREEN}`}
                        >
                          Change
                        </Link>
                      ) : null}
                    </div>
                  </>
                );
              }
              if (active.all_r1_teed_off) {
                return <PickStatus icon="lock" title="Pick window closed" detail="This tournament will count as a no-pick" warn />;
              }
              if (!pickWindowOpen) {
                // Find the PGA tournament immediately before the league's first scheduled tournament.
                const firstLeagueScheduled = active;
                const precedingTournament = firstLeagueScheduled && allGlobalTournaments
                  ? allGlobalTournaments
                      .filter((t) => t.start_date < firstLeagueScheduled.start_date && t.status !== "completed")
                      .sort((a, b) => b.start_date.localeCompare(a.start_date))[0]
                    ?? globalInProgress?.find((t) => t.start_date < firstLeagueScheduled.start_date)
                  : globalInProgress?.find((t) => active && t.start_date < active.start_date);
                return (
                  <PickStatus
                    icon="clock"
                    title="Picks not open yet"
                    detail={precedingTournament && `Picks open after ${fmtTournamentName(precedingTournament.name)} completes`}
                  />
                );
              }
              return (
                <>
                  <PickStatus icon="alert" title="No pick yet" warn />
                  <Link to={`/leagues/${leagueId}/pick`} className={BOARD_BUTTON}>
                    Make pick
                  </Link>
                </>
              );
            })()}
          </div>
        </div>
      ) : (() => {
        const hasCompletedTournaments = tournaments?.some((t) => t.status === "completed");
        const pendingTournament = tournaments?.find((t) => t.scoring_pending);

        if (pendingTournament) {
          // All tournaments have completed or are scheduled (no active tournament),
          // but at least one completed tournament still has earnings pending.
          // Don't show season-complete or playoff champion until scoring finishes.
          return (
            <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-5 py-5 text-amber-900">
              <Icon name="clock" className="w-6 h-6" />
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">Scoring in progress</h2>
                <p className="text-sm max-w-prose">
                  Official earnings for the {pendingTournament.name} are still being finalized.
                  Standings and results will update once scoring is complete.
                </p>
              </div>
            </div>
          );
        }

        if (hasCompletedTournaments) {
          // Season is over — all scheduled tournaments have completed
          const top3 = standings?.rows?.slice(0, 3) ?? [];
          const seasonYear = standings?.season_year;
          const completedCount = tournaments?.filter((t) => t.status === "completed").length ?? 0;

          // Playoff: find champion and runner-up from the final round
          const finalRound = bracket?.rounds?.[bracket.rounds.length - 1];
          const finalPod = finalRound?.status === "completed" ? finalRound.pods[0] : null;
          const playoffChampion = finalPod?.winner_user_id
            ? finalPod.members.find((m) => m.user_id === finalPod.winner_user_id)
            : null;
          const playoffRunnerUp = finalPod?.winner_user_id
            ? finalPod.members.find((m) => m.user_id !== finalPod.winner_user_id && !m.is_eliminated)
              ?? finalPod.members.find((m) => m.user_id !== finalPod.winner_user_id)
            : null;

          return (
            <>
              {/* Season complete board */}
              <div className="rounded-xl overflow-hidden border border-gray-200">
                <div className="bg-green-900 px-5 sm:px-6 py-6 text-white">
                  <p className="text-sm text-green-100">
                    {seasonYear ? `${seasonYear} season` : "Season"} complete
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold">
                    {playoffChampion ? "Regular season" : "Final standings"}
                  </h2>

                  {top3.length > 0 && (
                    <ol className="mt-5 border-t border-white/25">
                      {top3.map((row, i) => (
                        <li key={row.user_id} className="flex items-center gap-4 border-b border-white/25 py-3">
                          <span className="flex items-center justify-center w-10 h-10 flex-shrink-0 border border-white/60 bg-green-950 text-lg font-semibold tabular-nums">
                            {i + 1}
                          </span>
                          <span className={`flex-1 min-w-0 break-words ${i === 0 ? "text-xl font-semibold" : "text-base font-medium"}`}>
                            {row.display_name}
                          </span>
                          <span className={`tabular-nums ${i === 0 ? "text-xl font-semibold" : "text-base font-medium"}`}>
                            ${row.total_points.toLocaleString()}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                <div className="bg-white px-5 sm:px-6 py-2 flex items-center justify-between gap-4">
                  <p className="text-sm text-gray-600">
                    {completedCount} tournament{completedCount !== 1 ? "s" : ""} played
                  </p>
                  <Link to={`/leagues/${leagueId}/standings`} className={TEXT_LINK}>
                    Full standings
                  </Link>
                </div>
              </div>

              {/* Playoff champion — only when the final round is completed */}
              {playoffChampion && (
                <div className="rounded-xl border border-gray-200 bg-white">
                  <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4 px-5 sm:px-6 py-6">
                    <div className="min-w-0">
                      <p className="text-sm text-gray-600">Playoff champion</p>
                      <p className="text-2xl font-semibold text-gray-900 break-words">{playoffChampion.display_name}</p>
                      {playoffChampion.total_points != null && (
                        <p className="mt-1 text-sm text-gray-600 tabular-nums">
                          ${playoffChampion.total_points.toLocaleString()} playoff points
                        </p>
                      )}
                    </div>

                    {playoffRunnerUp && (
                      <div className="min-w-0">
                        <p className="text-sm text-gray-600">Runner-up</p>
                        <p className="text-base font-medium text-gray-900 break-words">{playoffRunnerUp.display_name}</p>
                        {playoffRunnerUp.total_points != null && (
                          <p className="mt-1 text-sm text-gray-600 tabular-nums">
                            ${playoffRunnerUp.total_points.toLocaleString()} playoff points
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-gray-200 px-5 sm:px-6 py-2 flex items-center justify-between gap-4">
                    <p className="text-sm text-gray-600">
                      {bracket?.rounds?.length ?? 0} round{(bracket?.rounds?.length ?? 0) !== 1 ? "s" : ""}
                    </p>
                    <Link to={`/leagues/${leagueId}/playoff`} className={TEXT_LINK}>
                      View bracket
                    </Link>
                  </div>
                </div>
              )}
            </>
          );
        }

        // Truly empty — no tournaments configured yet
        return (
          <div className="bg-white rounded-xl border border-gray-200 px-5 sm:px-6 py-8 space-y-1">
            <p className="text-lg font-semibold text-gray-900">No tournaments scheduled</p>
            <p className="text-sm text-gray-600 max-w-prose">
              {isManager
                ? "Head to Manage League to configure the tournament schedule."
                : "Your league manager hasn't set up the tournament schedule yet."}
            </p>
          </div>
        );
      })()}

      {/* Standings preview — top 5, with current user appended if outside top 5 */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-lg font-semibold text-gray-900">Standings</h2>
          {playoffSeeded && (
            <Link to={`/leagues/${leagueId}/standings?view=bracket`} className={TEXT_LINK}>
              Playoff bracket
            </Link>
          )}
        </div>
        {standings ? (() => {
          const top5 = standings.rows.slice(0, 5);
          const meInTop5 = top5.some((r) => r.user_id === currentUserId);
          const myRow = meInTop5
            ? null
            : standings.rows.find((r) => r.user_id === currentUserId) ?? null;

          return (
            <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
              <table className="min-w-full text-sm">
                <thead className="bg-green-900 text-white">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-medium w-12">Pos</th>
                    <th className="px-4 py-2.5 text-left font-medium">Player</th>
                    <th className="px-4 py-2.5 text-right font-medium">Points</th>
                  </tr>
                </thead>
                <tbody>
                  {top5.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-gray-600 text-sm">
                        No standings yet. Scores appear after tournaments complete.
                      </td>
                    </tr>
                  ) : (
                    <>
                      {top5.map((row, i) => (
                        <StandingsTr
                          key={row.user_id}
                          row={row}
                          isMe={row.user_id === currentUserId}
                          stripe={i % 2 !== 0}
                          leagueId={leagueId}
                        />
                      ))}
                      {myRow && (
                        <StandingsTr
                          key={myRow.user_id}
                          row={myRow}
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
              <div className="flex items-center justify-center px-3 py-1">
                {standings.rows.length > 5 ? (
                  <Link
                    to={`/leagues/${leagueId}/standings?view=standings&expand=1`}
                    className={TEXT_LINK}
                  >
                    View all {standings.rows.length} members
                  </Link>
                ) : (
                  <span />
                )}
              </div>
            </div>
          );
        })() : (
          // The shared skeleton's header is a gradient; flatten it here.
          <div className="[&_thead]:bg-none [&_thead]:bg-green-900">
            <SkeletonStandingsTable rows={5} />
          </div>
        )}
      </div>

      {/* Quick links */}
      <div className="flex justify-center gap-2">
        <Link
          to={`/leagues/${leagueId}/roster`}
          className={`inline-flex items-center min-h-11 px-4 text-sm font-medium text-gray-800 bg-white border border-gray-300 hover:border-gray-500 rounded-lg transition-colors ${FOCUS}`}
        >
          League roster
        </Link>
        <Link
          to={`/leagues/${leagueId}/rules`}
          className={`inline-flex items-center min-h-11 px-4 text-sm font-medium text-gray-800 bg-white border border-gray-300 hover:border-gray-500 rounded-lg transition-colors ${FOCUS}`}
        >
          League rules
        </Link>
      </div>
    </div>
  );
}
