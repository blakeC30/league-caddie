/**
 * PlatformAdmin — platform-level administration panel.
 *
 * Accessible only to users with is_platform_admin = true.
 * Non-platform-admins are redirected to the leagues list.
 *
 * Responsibilities:
 *   - Platform statistics dashboard (aggregated counts, no PII)
 *   - Manual data sync: trigger ESPN schedule + field + results scraping
 *   - Per-tournament sync: sync or force-sync individual tournaments
 */

import { useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { adminApi, leaguesApi, type AdminStats } from "../api/endpoints";
import { useAuthStore } from "../store/authStore";
import { useMyLeagues } from "../hooks/useLeague";
import { useTournaments } from "../hooks/usePick";
import { Spinner } from "../components/Spinner";
import { SkeletonBlock, TournamentListSkeleton } from "../components/Skeleton";
import { BUTTON, BUTTON_DANGER, BUTTON_SECONDARY, CARD, FOCUS, INPUT, PAGE_TITLE, SECTION_TITLE, TABLE_HEAD, TEXT_LINK } from "../styles";

const CODE = "bg-gray-100 px-1 py-0.5 rounded";
const LABEL = "block text-sm font-medium text-gray-900 mb-1";

function StatRows({ title, rows }: { title: string; rows: [label: string, value: string | number][] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-gray-900 pb-2">{title}</h3>
      <dl className="border-t border-gray-200 divide-y divide-gray-200 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2">
            <dt className="text-gray-600">{label}</dt>
            <dd className="font-semibold text-gray-900 tabular-nums">{value.toLocaleString()}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

type ConfirmAction = { label: string; description: string; onConfirm: () => void };

export function PlatformAdmin() {
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    document.title = "Admin — League Caddie";
  }, []);

  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  useEffect(() => () => { timersRef.current.forEach(clearTimeout); }, []);

  const [syncStatus, setSyncStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [syncResult, setSyncResult] = useState<string>("");

  // Per-tournament sync state — maps pga_tour_id → current sync status
  const [syncState, setSyncState] = useState<Record<string, "idle" | "syncing" | "done" | "error">>({});

  // Bulk sync state
  const [bulkSyncStatus, setBulkSyncStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [bulkSyncProgress, setBulkSyncProgress] = useState<{ done: number; total: number }>({ done: 0, total: 0 });

  // Import members state
  const [importLeagueId, setImportLeagueId] = useState("");
  const [importMembersFile, setImportMembersFile] = useState<File | null>(null);
  const [importMembersStatus, setImportMembersStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [importMembersResult, setImportMembersResult] = useState<string>("");

  // Import picks state
  const [picksLeagueId, setPicksLeagueId] = useState("");
  const [picksTournamentId, setPicksTournamentId] = useState("");
  const [importPicksFile, setImportPicksFile] = useState<File | null>(null);
  const [importPicksStatus, setImportPicksStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [importPicksResult, setImportPicksResult] = useState<string>("");

  // Leagues for dropdowns
  const { data: myLeagues } = useMyLeagues();
  // League tournaments for picks dropdown
  const [leagueTournaments, setLeagueTournaments] = useState<{ id: string; name: string; status: string }[]>([]);
  useEffect(() => {
    if (!picksLeagueId) { setLeagueTournaments([]); return; }
    leaguesApi.getTournaments(picksLeagueId).then((ts) => {
      setLeagueTournaments(
        ts.map((t) => ({
          id: t.id,
          name: t.name,
          status: t.status,
        }))
      );
    }).catch(() => setLeagueTournaments([]));
  }, [picksLeagueId]);

  const { data: tournaments, isLoading: tournamentsLoading } = useTournaments();
  const { data: stats, isLoading: statsLoading, refetch: refetchStats } = useQuery<AdminStats>({
    queryKey: ["adminStats"],
    queryFn: adminApi.getStats,
    // Only fetch when we know the user is a platform admin — auth guard below
    // handles non-admins, but we skip the network call entirely if user hasn't loaded yet.
    enabled: !!user?.is_platform_admin,
    staleTime: 60_000, // 1 minute — stats don't need to be real-time
  });

  // Redirect anyone who isn't a platform admin.
  if (user && !user.is_platform_admin) {
    return <Navigate to="/leagues" replace />;
  }

  async function handleFullSync() {
    setSyncStatus("running");
    setSyncResult("");
    try {
      const result = await adminApi.fullSync(undefined, true);
      setSyncResult(JSON.stringify(result, null, 2));
      setSyncStatus("done");
    } catch {
      setSyncStatus("error");
      setSyncResult("Sync failed — check backend logs.");
    }
  }

  async function handleSync(pgaTourId: string) {
    setSyncState((s) => ({ ...s, [pgaTourId]: "syncing" }));
    try {
      await adminApi.syncTournamentForce(pgaTourId);
      setSyncState((s) => ({ ...s, [pgaTourId]: "done" }));
      const t1 = setTimeout(() => setSyncState((s) => ({ ...s, [pgaTourId]: "idle" })), 3000);
      timersRef.current.add(t1);
    } catch {
      setSyncState((s) => ({ ...s, [pgaTourId]: "error" }));
      const t2 = setTimeout(() => setSyncState((s) => ({ ...s, [pgaTourId]: "idle" })), 4000);
      timersRef.current.add(t2);
    }
  }

  async function handleBulkSync() {
    if (!sortedTournaments.length) return;
    setBulkSyncStatus("running");
    setBulkSyncProgress({ done: 0, total: sortedTournaments.length });
    let hadError = false;
    for (const t of sortedTournaments) {
      setSyncState((s) => ({ ...s, [t.pga_tour_id]: "syncing" }));
      try {
        await adminApi.syncTournamentForce(t.pga_tour_id);
        setSyncState((s) => ({ ...s, [t.pga_tour_id]: "done" }));
      } catch {
        setSyncState((s) => ({ ...s, [t.pga_tour_id]: "error" }));
        hadError = true;
      }
      setBulkSyncProgress((p) => ({ ...p, done: p.done + 1 }));
    }
    setBulkSyncStatus(hadError ? "error" : "done");
    const t3 = setTimeout(() => {
      setBulkSyncStatus("idle");
      setSyncState({});
    }, 4000);
    timersRef.current.add(t3);
  }

  // Sort tournaments most-recent-first by start_date
  const sortedTournaments = tournaments
    ? [...tournaments].sort((a, b) => b.start_date.localeCompare(a.start_date))
    : [];

  const TIER_LABELS: Record<string, string> = {
    starter: "Starter",
    standard: "Standard",
    pro: "Pro",
    elite: "Elite",
    unknown: "Unknown",
  };

  return (
    <div className="space-y-10">
      <h1 className={PAGE_TITLE}>Platform Admin</h1>

      {/* ── Platform Stats ───────────────────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className={SECTION_TITLE}>Platform Stats</h2>
          <button type="button" onClick={() => refetchStats()} className={TEXT_LINK}>Refresh</button>
        </div>

        {statsLoading ? (
          <SkeletonBlock className="h-64" />
        ) : stats ? (
          <>
            {/* The only figure that needs action, so it leads when there are any. */}
            {stats.open_webhook_failures > 0 && (
              <p role="alert" className="flex items-baseline justify-between gap-4 bg-red-50 border border-red-200 rounded-xl px-5 py-4 font-semibold text-red-700">
                Webhook Failures
                <span className="text-2xl tabular-nums">{stats.open_webhook_failures.toLocaleString()}</span>
              </p>
            )}
            <div className={`${CARD} grid gap-x-10 gap-y-6 sm:grid-cols-2`}>
              <StatRows
                title="Leagues"
                rows={[
                  ["Total Leagues", stats.total_leagues],
                  ["Paid This Season", stats.paid_leagues_this_year],
                  ["With Playoffs", stats.leagues_with_playoffs],
                  ["Accepting Members", stats.leagues_accepting_requests],
                  ["Deleted Leagues", stats.deleted_leagues_total],
                ]}
              />
              <StatRows
                title="Users and picks"
                rows={[
                  ["Total Users", stats.total_users],
                  ["New (30d)", stats.new_users_30d],
                  ["Active Members", stats.total_approved_memberships],
                  ["Avg Members / League", stats.avg_members_per_league.toFixed(1)],
                  ["Total Picks", stats.total_picks],
                  ["Picks (7d)", stats.picks_last_7d],
                ]}
              />
              <StatRows
                title="Tournaments"
                rows={[
                  ["Completed", stats.tournaments_completed],
                  ["In Progress", stats.tournaments_in_progress],
                  ["Scheduled", stats.tournaments_scheduled],
                  ...(stats.open_webhook_failures === 0 ? [["Webhook Failures", 0] as [string, number]] : []),
                ]}
              />
              {stats.leagues_by_tier.length === 0 ? (
                <div className="text-sm">
                  <h3 className="font-semibold text-gray-900 pb-2">Leagues by Tier (this season)</h3>
                  <p className="border-t border-gray-200 py-2 text-gray-600">No paid leagues yet.</p>
                </div>
              ) : (
                <StatRows
                  title="Leagues by Tier (this season)"
                  rows={stats.leagues_by_tier.map(({ tier, count }) => [TIER_LABELS[tier] ?? tier, count])}
                />
              )}
            </div>
          </>
        ) : (
          <p role="alert" className="text-sm text-red-700">Failed to load stats.</p>
        )}
      </section>

      {/* Full data sync */}
      <section>
        <h2 className={`${SECTION_TITLE} mb-2`}>Schedule Sync</h2>
        <p className="max-w-prose text-sm text-gray-600 mb-4">
          Fetches the current year's PGA Tour schedule from ESPN and upserts any new or updated
          tournaments into the database, then clears and re-fetches all round data for every
          in-progress and completed event. Use this to pick up newly announced tournaments,
          date changes, or to force a clean overwrite of all cached results.
          The daily scheduler runs a non-overwrite version of this automatically at 6 AM UTC.
        </p>
        <button
          onClick={() =>
            setConfirmAction({
              label: "Sync Schedule + Force Overwrite All",
              description:
                "This will clear and re-fetch all round data for every in-progress and completed tournament. Continue?",
              onConfirm: handleFullSync,
            })
          }
          disabled={syncStatus === "running"}
          className={BUTTON_DANGER}
        >
          {syncStatus === "running" ? "Syncing…" : "Sync Schedule + Force Overwrite All"}
        </button>

        {syncResult && (
          <pre
            className={`mt-4 text-xs rounded-lg p-4 overflow-auto max-h-64 ${
              syncStatus === "error"
                ? "bg-red-50 text-red-700 border border-red-200"
                : "bg-gray-50 text-gray-700 border border-gray-200"
            }`}
          >
            {syncResult}
          </pre>
        )}
      </section>

      {/* Per-tournament sync */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-4 mb-2">
          <h2 className={SECTION_TITLE}>Tournament Sync</h2>
          <div className="flex items-center gap-2">
            {bulkSyncStatus === "running" && (
              <span className="text-sm text-gray-600 tabular-nums">
                {bulkSyncProgress.done}/{bulkSyncProgress.total}
              </span>
            )}
            {bulkSyncStatus === "done" && (
              <span className="text-sm text-green-800 font-medium">All done</span>
            )}
            {bulkSyncStatus === "error" && (
              <span className="text-sm text-red-700 font-medium">Some failed</span>
            )}
            <button
              title="Force sync all tournaments (clear & re-fetch all data)"
              disabled={bulkSyncStatus === "running"}
              onClick={() =>
                setConfirmAction({
                  label: "Force Sync All Tournaments",
                  description:
                    "This will clear and re-fetch all round data for every tournament one by one. This may take a while. Continue?",
                  onConfirm: handleBulkSync,
                })
              }
              className={BUTTON_DANGER}
            >
              {bulkSyncStatus === "running" ? "Syncing…" : "Force Sync All"}
            </button>
          </div>
        </div>
        <p className="max-w-prose text-sm text-gray-600 mb-4">
          Force-sync individual tournaments — clears all cached round data and re-fetches everything from ESPN.
        </p>

        {tournamentsLoading ? (
          <TournamentListSkeleton />
        ) : sortedTournaments.length === 0 ? (
          <p className={`${CARD} text-sm text-gray-600`}>No tournaments found. Run a full sync first.</p>
        ) : (
          <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={TABLE_HEAD}>
                <tr>
                  <th className="px-3 sm:px-4 py-2.5 text-left font-medium">Tournament</th>
                  <th className="px-3 sm:px-4 py-2.5 text-left font-medium hidden sm:table-cell">Dates</th>
                  <th className="px-3 sm:px-4 py-2.5 text-left font-medium">Status</th>
                  <th className="px-3 sm:px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {sortedTournaments.map((t) => {
                  const state = syncState[t.pga_tour_id] ?? "idle";
                  const isSyncing = state === "syncing";

                  return (
                    <tr key={t.id} className="hover:bg-gray-50 transition-colors">
                      {/* Name */}
                      <td className="px-3 sm:px-4 py-2 font-medium text-gray-900">
                        {t.name}
                      </td>

                      {/* Dates — hidden on mobile */}
                      <td className="px-3 sm:px-4 py-2 text-gray-600 hidden sm:table-cell whitespace-nowrap">
                        {t.start_date} – {t.end_date}
                      </td>

                      {/* Status */}
                      <td className={`px-3 sm:px-4 py-2 ${t.status === "in_progress" ? "font-semibold text-green-800" : "text-gray-600"}`}>
                        {{ completed: "Completed", in_progress: "In Progress", scheduled: "Scheduled" }[t.status]}
                      </td>

                      {/* Sync action buttons */}
                      <td className="px-3 sm:px-4 py-2 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {/* Result indicator */}
                          {state === "done" && (
                            <span className="text-sm text-green-800 font-medium">Done</span>
                          )}
                          {state === "error" && (
                            <span className="text-sm text-red-700 font-medium">Failed</span>
                          )}
                          {state === "syncing" && (
                            <span className="text-sm text-gray-600">Syncing…</span>
                          )}

                          {/* Force sync button */}
                          <button
                            title="Force sync (clear & re-fetch all data)"
                            disabled={isSyncing}
                            onClick={() =>
                              setConfirmAction({
                                label: `Force Sync: ${t.name}`,
                                description:
                                  "This will clear all cached round data for this tournament and re-fetch everything from ESPN. Continue?",
                                onConfirm: () => handleSync(t.pga_tour_id),
                              })
                            }
                            className={BUTTON_SECONDARY}
                          >
                            Sync
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── Import Members Section ───────────────────────────────── */}
      <section className="bg-white border border-gray-200 rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-semibold text-gray-800">Import Members</h2>
        <p className="text-sm text-gray-500">
          Upload a CSV file with <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">name,email</code> columns to bulk-add members to a league.
          New accounts are created with password <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">password123</code>.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">League</label>
            <select
              value={importLeagueId}
              onChange={(e) => setImportLeagueId(e.target.value)}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
            >
              <option value="">Select a league</option>
              {myLeagues?.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">CSV File</label>
            <input
              type="file"
              accept=".csv"
              onChange={(e) => setImportMembersFile(e.target.files?.[0] ?? null)}
              className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-green-50 file:text-green-700 hover:file:bg-green-100"
            />
          </div>
        </div>

        <button
          disabled={!importLeagueId || !importMembersFile || importMembersStatus === "running"}
          onClick={async () => {
            if (!importMembersFile) return;
            setImportMembersStatus("running");
            setImportMembersResult("");
            try {
              const result = await adminApi.importMembers(importLeagueId, importMembersFile);
              setImportMembersStatus("done");
              setImportMembersResult(JSON.stringify(result, null, 2));
            } catch (err: unknown) {
              setImportMembersStatus("error");
              const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
              setImportMembersResult(typeof detail === "string" ? detail : JSON.stringify(detail, null, 2));
            }
          }}
          className="bg-green-800 hover:bg-green-700 disabled:opacity-40 text-white font-semibold px-5 py-2.5 rounded-xl text-sm transition-colors"
        >
          {importMembersStatus === "running" ? <Spinner /> : "Import Members"}
        </button>

        {importMembersResult && (
          <pre className={`text-xs p-4 rounded-xl overflow-x-auto ${importMembersStatus === "error" ? "bg-red-50 text-red-700" : "bg-gray-50 text-gray-700"}`}>
            {importMembersResult}
          </pre>
        )}
      </section>

      {/* ── Import Picks Section ──────────────────────────────────── */}
      <section className={`${CARD} space-y-4`}>
        <h2 className={SECTION_TITLE}>Import Picks</h2>
        <p className="max-w-prose text-sm text-gray-600">
          Upload a CSV file with <code className={CODE}>email,golfer_name</code> columns.
          Use <code className={CODE}>No Pick</code> for members who didn&apos;t pick.
          Completed tournaments are auto-scored after import.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="picksLeague" className={LABEL}>League</label>
            <select
              id="picksLeague"
              value={picksLeagueId}
              onChange={(e) => { setPicksLeagueId(e.target.value); setPicksTournamentId(""); }}
              className={INPUT}
            >
              <option value="">Select a league</option>
              {myLeagues?.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="picksTournament" className={LABEL}>Tournament</label>
            <select
              id="picksTournament"
              value={picksTournamentId}
              onChange={(e) => setPicksTournamentId(e.target.value)}
              disabled={!picksLeagueId}
              className={`${INPUT} disabled:opacity-50`}
            >
              <option value="">Select a tournament</option>
              {leagueTournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="picksFile" className={LABEL}>CSV File</label>
            <input
              id="picksFile"
              type="file"
              accept=".csv"
              onChange={(e) => setImportPicksFile(e.target.files?.[0] ?? null)}
              className={`w-full min-h-11 text-sm text-gray-600 file:mr-4 file:min-h-11 file:px-4 file:rounded-lg file:border file:border-solid file:border-gray-300 file:text-sm file:font-medium file:bg-white file:text-gray-800 rounded-lg ${FOCUS}`}
            />
          </div>
        </div>

        <button
          disabled={!picksLeagueId || !picksTournamentId || !importPicksFile || importPicksStatus === "running"}
          onClick={async () => {
            if (!importPicksFile) return;
            setImportPicksStatus("running");
            setImportPicksResult("");
            try {
              const result = await adminApi.importPicks(picksLeagueId, picksTournamentId, importPicksFile);
              setImportPicksStatus("done");
              setImportPicksResult(JSON.stringify(result, null, 2));
            } catch (err: unknown) {
              setImportPicksStatus("error");
              const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
              setImportPicksResult(typeof detail === "string" ? detail : JSON.stringify(detail, null, 2));
            }
          }}
          className={BUTTON}
        >
          {importPicksStatus === "running" ? <Spinner /> : "Import Picks"}
        </button>

        {importPicksResult && (
          <pre className={`text-xs p-4 rounded-lg overflow-x-auto ${importPicksStatus === "error" ? "bg-red-50 text-red-700" : "bg-gray-50 text-gray-700"}`}>
            {importPicksResult}
          </pre>
        )}
      </section>

      {/* Confirmation modal */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          onKeyDown={(e) => { if (e.key === "Escape") setConfirmAction(null); }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
        >
          <div className="bg-white rounded-xl shadow-lg w-full max-w-sm p-5 sm:p-6 space-y-4">
            <h2 id="confirm-title" className={SECTION_TITLE}>{confirmAction.label}</h2>
            <p className="text-sm text-gray-600">{confirmAction.description}</p>
            <div className="flex justify-end gap-3">
              <button type="button" autoFocus onClick={() => setConfirmAction(null)} className={BUTTON_SECONDARY}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmAction.onConfirm();
                  setConfirmAction(null);
                }}
                className={`inline-flex items-center justify-center min-h-11 px-5 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg transition-colors ${FOCUS}`}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
