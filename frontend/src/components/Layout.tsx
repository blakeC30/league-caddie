/**
 * Layout — shared navigation shell + auth guard.
 *
 * Wraps every authenticated page. Redirects to /login if there is no token
 * and bootstrapping is complete (i.e. the silent refresh already failed).
 * Shows a loading screen while the refresh attempt is still in flight.
 */

import { useEffect, type ReactNode } from "react";
import { Link, Navigate, Outlet, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useIsManager, useLeague, useLeagueLink, useSeason } from "../hooks/useLeague";
import { TEXT_LINK } from "../styles";
import { FlagIcon } from "./FlagIcon";

export function Layout() {
  const { token, user, bootstrapping, logout } = useAuth();
  const { leagueId } = useParams<{ leagueId?: string }>();
  const location = useLocation();

  // Nothing is asked for until the session is restored, or every request would be refused first.
  const readyId = token ? leagueId ?? "" : "";
  const { data: league, error: leagueError } = useLeague(readyId);
  const leagueStatus = (leagueError as { response?: { status?: number } } | null)?.response?.status;
  const season = useSeason();
  const link = useLeagueLink(leagueId ?? "");
  // Remembered so the Manage tab doesn't pop in once the members load. It only decides whether the tab shows.
  const roleKey = `league-manager:${user?.id}:${leagueId}`;
  const loadedRole = useIsManager(readyId);
  const isManager = season ? false : loadedRole ?? localStorage.getItem(roleKey) === "true";
  useEffect(() => {
    if (leagueId && user && !season && loadedRole !== undefined) localStorage.setItem(roleKey, String(loadedRole));
  }, [leagueId, user, season, roleKey, loadedRole]);

  // The part after /leagues/:id decides the tab; pages without their own tab light the one they belong to.
  const section = location.pathname.split("/")[3] ?? "";
  const onDashboard = ["", "tournaments", "roster", "rules"].includes(section);
  const onPicks = section === "picks" || section === "pick";
  const onStandings = section === "standings" || section === "playoff";

  function navLink(to: string, label: string, active: boolean) {
    return (
      <Link
        to={to}
        className={`inline-flex items-center h-14 pt-0.5 border-b-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white ${
          active
            ? "text-white border-green-300"
            : "text-green-100 border-transparent hover:text-white"
        }`}
      >
        {label}
      </Link>
    );
  }

  function mobileNavTab(to: string, label: string, active: boolean, icon: ReactNode) {
    return (
      <Link
        key={to}
        to={to}
        className={`flex-1 flex flex-col items-center justify-center gap-0.5 border-t-2 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white ${
          active ? "text-white border-green-300" : "text-green-200 border-transparent"
        }`}
      >
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
          {icon}
        </svg>
        <span className="text-xs font-medium">{label}</span>
      </Link>
    );
  }

  if (bootstrapping) {
    return <div className="min-h-screen bg-gray-50" />;
  }

  if (!token) {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }

  // Not a member, or no such league. Anything else, such as 402 for a league without a plan, is shown by the page.
  if (leagueId && (leagueStatus === 403 || leagueStatus === 404)) {
    return <Navigate to="/leagues" replace />;
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Top nav */}
      <header className="bg-green-900 text-white">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center">
          <Link
            to="/leagues"
            className="mr-auto flex items-center gap-2 min-h-11 font-display text-lg font-bold text-white hover:text-green-200 transition-colors rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <FlagIcon className="w-5 h-5 flex-shrink-0" />
            League Caddie
          </Link>

          {/* Page links — phones use the bottom tab bar instead */}
          {(leagueId || user?.is_platform_admin) && (
            <nav className="hidden sm:flex items-center gap-3 md:gap-5">
              {leagueId && (
                <>
                  {navLink(link(), "Dashboard", onDashboard)}
                  {navLink(link("/picks"), "Picks", onPicks)}
                  {navLink(link("/standings"), "Standings", onStandings)}
                  {isManager && navLink(`/leagues/${leagueId}/manage`, "Manage", section === "manage")}
                </>
              )}
              {user?.is_platform_admin && navLink("/admin", "Admin", location.pathname === "/admin")}
              {/* The icon has 12px of its own space, so the right margin is smaller to look even. */}
              <span aria-hidden="true" className="ml-1 mr-1 md:mr-3 h-5 w-px bg-white/40" />
            </nav>
          )}

          <div className="flex items-center gap-2 sm:gap-0">
            <Link
              to="/settings"
              className="inline-flex items-center justify-center w-11 h-11 text-green-100 hover:text-white rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              aria-label="Account settings"
              title="Account settings"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
              </svg>
            </Link>
            <button
              onClick={logout}
              className="min-h-11 text-sm text-green-100 hover:text-white transition-colors rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      {/* Page content — extra bottom padding on mobile to clear the tab bar */}
      <main className={`flex-1 max-w-5xl mx-auto w-full px-4 pt-5 sm:pt-8 ${leagueId ? "pb-24 sm:pb-8" : "pb-8"}`}>
        {season && league && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 rounded-lg bg-stone-200 px-4 py-1 text-sm text-gray-900">
            <span className="py-1">You’re looking at the <strong>{season} season</strong>.</span>
            {/* Someone who has left gets no invite code, and can't open the current season. */}
            <Link to={league.invite_code ? `/leagues/${leagueId}` : "/leagues"} className={TEXT_LINK}>
              {league.invite_code ? `Back to ${league.season_year}` : "My Leagues"}
            </Link>
          </div>
        )}
        <Outlet />
      </main>

      {/* Footer — hidden on mobile inside a league (bottom tab bar takes that space) */}
      <footer className={`bg-green-900 py-6 ${leagueId ? "hidden sm:block" : ""}`}>
        <div className="max-w-5xl mx-auto px-4 space-y-3">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-green-200">
            <span className="inline-flex items-center gap-1.5 font-display font-bold text-white">
              <FlagIcon className="w-4 h-4 flex-shrink-0" />
              League Caddie
            </span>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <Link to="/leagues" className="inline-flex items-center min-h-11 sm:min-h-0 hover:text-white transition-colors rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                My Leagues
              </Link>
              <Link to="/terms" className="inline-flex items-center min-h-11 sm:min-h-0 hover:text-white transition-colors rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                Terms of Service
              </Link>
              <Link to="/privacy" className="inline-flex items-center min-h-11 sm:min-h-0 hover:text-white transition-colors rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                Privacy Policy
              </Link>
              <a href="mailto:support@league-caddie.com" className="inline-flex items-center min-h-11 sm:min-h-0 hover:text-white transition-colors rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                Contact us
              </a>
            </div>
          </div>
          <p className="text-center text-xs text-green-200">
            © {new Date().getFullYear()} League Caddie LLC
          </p>
        </div>
      </footer>

      {/* Mobile bottom tab bar — only rendered inside a league */}
      {leagueId && (
        <nav className="sm:hidden fixed bottom-0 inset-x-0 bg-green-900 z-50">
          <div className="flex h-16">
            {mobileNavTab(
              link(),
              "Dashboard",
              onDashboard,
              <path strokeLinecap="round" strokeLinejoin="round" d="m2.25 12 8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
            )}
            {mobileNavTab(
              link("/picks"),
              "Picks",
              onPicks,
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            )}
            {mobileNavTab(
              link("/standings"),
              "Standings",
              onStandings,
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" />
            )}
            {isManager && mobileNavTab(
              `/leagues/${leagueId}/manage`,
              "Manage",
              section === "manage",
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 1 1-3 0m3 0a1.5 1.5 0 1 0-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 0 1-3 0m3 0a1.5 1.5 0 0 0-3 0m-9.75 0h9.75" />
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
