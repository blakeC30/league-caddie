/**
 * Roster — displays all league members with name and contact details.
 * Searchable and paginated (25 per page).
 */

import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ClearableInput } from "../components/ClearableInput";
import { useRoster, useLeagueMembers } from "../hooks/useLeague";
import { useAuthStore } from "../store/authStore";
import { RosterSkeleton } from "../components/Skeleton";
import { BUTTON_SECONDARY, CARD, PAGE_TITLE, SECTION_TITLE, TABLE_HEAD, TEXT_LINK } from "../styles";

const TH = "px-3 sm:px-4 py-2.5 text-left font-medium";
const TD = "px-3 sm:px-4 py-3";

const PAGE_SIZE = 25;

export function Roster() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const { data: roster, isLoading, isError } = useRoster(leagueId!);
  const { data: members } = useLeagueMembers(leagueId!);
  const currentUser = useAuthStore((s) => s.user);
  const isManager = members?.some((m) => m.user_id === currentUser?.id && m.role === "manager") ?? false;
  const showEmails = isManager && roster?.some((m) => m.email != null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    document.title = "Roster — League Caddie";
  }, []);

  // Reset to page 1 when search changes
  useEffect(() => {
    setPage(1);
  }, [search]);

  const sorted = useMemo(
    () =>
      roster
        ? [...roster].sort((a, b) =>
            a.display_name
              .trim()
              .localeCompare(b.display_name.trim(), undefined, { sensitivity: "base" }),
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

  if (isLoading) {
    return <RosterSkeleton />;
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to={`/leagues/${leagueId}`} className={TEXT_LINK}>Back to dashboard</Link>
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className={PAGE_TITLE}>Roster</h1>
          {sorted.length > 0 && (
            <p role="status" className="text-sm text-gray-600">
              {filtered.length === sorted.length
                ? `${sorted.length} ${sorted.length === 1 ? "member" : "members"}`
                : `${filtered.length} of ${sorted.length} members`}
            </p>
          )}
        </div>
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
        <p role="alert" className="text-sm text-red-700">The roster couldn't be loaded. Refresh the page to try again.</p>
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
        <>
          <div className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={TABLE_HEAD}>
                <tr>
                  <th className={TH}>Display name</th>
                  <th className={TH}>Name</th>
                  <th className={TH}>Joined</th>
                  {showEmails && <th className={TH}>Email</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {paginated.map((member) => (
                  <tr key={member.user_id}>
                    <td className={`${TD} font-medium text-gray-900 break-words`}>
                      {member.display_name}
                      {member.role === "manager" && <span className="block font-normal text-gray-600">Manager</span>}
                    </td>
                    <td className={`${TD} text-gray-600 break-words`}>
                      {`${member.first_name} ${member.last_name}`.trim() || "—"}
                    </td>
                    <td className={`${TD} text-gray-600 whitespace-nowrap`}>
                      {member.joined_at ? new Date(member.joined_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"}
                    </td>
                    {showEmails && <td className={`${TD} text-gray-600 whitespace-nowrap`}>{member.email}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between sm:justify-center gap-4">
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
        </>
      )}
    </div>
  );
}
