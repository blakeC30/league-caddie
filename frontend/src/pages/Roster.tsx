/**
 * Roster — displays all league members with name and contact details.
 * Searchable and paginated (25 per page).
 */

import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ClearableInput } from "../components/ClearableInput";
import { LoadError } from "../components/LoadError";
import { PlanRequired } from "../components/PlanRequired";
import { useRoster, useIsManager, useLeaguePurchase } from "../hooks/useLeague";
import { RosterSkeleton } from "../components/Skeleton";
import { BUTTON_SECONDARY, CARD, PAGE_TITLE, SECTION_TITLE, TABLE, TABLE_HEAD, TEXT_LINK } from "../styles";

const TD = "py-3.5";

const PAGE_SIZE = 25;

export function Roster() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const { data: roster, isLoading, isError, refetch } = useRoster(leagueId!);
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");
  const isManager = useIsManager(leagueId!);
  const showEmails = isManager && roster?.some((m) => m.email != null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    document.title = "League Roster — League Caddie";
  }, []);

  // Reset to page 1 when search changes
  useEffect(() => {
    setPage(1);
  }, [search]);

  const sorted = useMemo(
    () =>
      roster
        ? [...roster].sort((a, b) =>
            a.display_name.trim().localeCompare(b.display_name.trim(), undefined, { sensitivity: "base" }),
          )
        : [],
    [roster],
  );

  const filtered = useMemo(() => {
    if (!search.trim()) return sorted;
    const q = search.toLowerCase();
    return sorted.filter(
      (m) =>
        m.display_name.toLowerCase().includes(q) ||
        `${m.first_name} ${m.last_name}`.toLowerCase().includes(q) ||
        (m.email && m.email.toLowerCase().includes(q)),
    );
  }, [sorted, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Purchase gate — before errors, because the requests are refused without a plan
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} />;
  }

  if (isLoading) {
    return <RosterSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className={PAGE_TITLE}>League Roster</h1>
        {sorted.length > 0 && (
          <p role="status" className="text-sm text-gray-600">
            {filtered.length === sorted.length
              ? `${sorted.length} ${sorted.length === 1 ? "member" : "members"}`
              : `${filtered.length} of ${sorted.length} members`}
          </p>
        )}
      </div>

      {sorted.length > 0 && (
        <div className="w-full sm:w-72">
          <ClearableInput
            placeholder="Search members"
            aria-label="Search members"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch("")}
          />
        </div>
      )}

      {isError ? (
        <LoadError what="the roster" onRetry={refetch} />
      ) : sorted.length === 0 ? (
        <div className={`${CARD} space-y-1`}>
          <h2 className={SECTION_TITLE}>No members yet</h2>
          {isManager && (
            <p className="text-sm text-gray-600">
              Share the invite link from the{" "}
              <Link to={`/leagues/${leagueId}/manage`} className={TEXT_LINK}>Manage page</Link>.
            </p>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-sm text-gray-600 break-words">No members match "{search}".</p>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          {/* Phones scroll the table sideways */}
          <div className="overflow-x-auto">
            <table className={`${TABLE} min-w-[600px]`}>
              <thead className={TABLE_HEAD}>
                <tr>
                  <th className="text-left">Display name</th>
                  <th className="text-left">First name</th>
                  <th className="text-left">Last name</th>
                  <th className="text-left">Role</th>
                  <th className="text-left">Joined</th>
                  {showEmails && <th className="text-left">Email</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {paginated.map((m) => (
                  <tr key={m.user_id} className="even:bg-gray-50">
                    <td className={`${TD} font-medium text-gray-900`}>{m.display_name}</td>
                    <td className={`${TD} text-gray-700`}>{m.first_name || "—"}</td>
                    <td className={`${TD} text-gray-700`}>{m.last_name || "—"}</td>
                    <td className={`${TD} ${m.role === "manager" ? "font-semibold text-green-800" : "text-gray-600"}`}>
                      {m.role === "manager" ? "Manager" : "Member"}
                    </td>
                    <td className={`${TD} text-gray-600 whitespace-nowrap`}>
                      {m.joined_at ? new Date(m.joined_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"}
                    </td>
                    {showEmails && <td className={`${TD} text-gray-600 whitespace-nowrap`}>{m.email}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between sm:justify-center gap-4 border-t border-gray-200 bg-gray-50 px-3 sm:px-5 py-3">
              <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className={BUTTON_SECONDARY}>
                Previous
              </button>
              <span className="text-sm text-gray-600 tabular-nums">
                {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
              </span>
              <button type="button" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className={BUTTON_SECONDARY}>
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
