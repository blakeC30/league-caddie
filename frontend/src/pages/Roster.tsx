/**
 * Roster — displays all league members with name and contact details.
 * Searchable and paginated (25 per page).
 */

import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BackLink } from "../components/BackLink";
import { ClearableInput } from "../components/ClearableInput";
import { LoadError } from "../components/LoadError";
import { PlanRequired } from "../components/PlanRequired";
import { useRoster, useIsManager, useLeaguePurchase } from "../hooks/useLeague";
import { useAuthStore } from "../store/authStore";
import { RosterSkeleton } from "../components/Skeleton";
import { BUTTON_SECONDARY, CARD, PAGE_TITLE, ROW_MINE, SECTION_TITLE, TABLE_HEAD, TEXT_LINK } from "../styles";

const TH = "px-4 py-3 text-left font-medium";
const TD = "px-4 py-3.5";

const PAGE_SIZE = 25;

export function Roster() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const { data: roster, isLoading, isError, refetch } = useRoster(leagueId!);
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");
  const currentUser = useAuthStore((s) => s.user);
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
        ? [...roster].sort(
            (a, b) =>
              Number(b.role === "manager") - Number(a.role === "manager") ||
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

  // Phones get a list and wider screens a table, from the same text.
  const rows = paginated.map((m) => ({
    id: m.user_id,
    isMe: m.user_id === currentUser?.id,
    name: (
      <>
        {m.display_name}
        {m.user_id === currentUser?.id && <span className="sr-only"> (you)</span>}
        {m.role === "manager" && <span className="ml-2 font-medium text-green-800">Manager</span>}
      </>
    ),
    realName: `${m.first_name} ${m.last_name}`.trim(),
    joined: m.joined_at && new Date(m.joined_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    email: showEmails ? m.email : null,
  }));

  return (
    <div className="space-y-6">
      <div>
        <BackLink to={`/leagues/${leagueId}`} />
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
        <>
          <ul className="sm:hidden bg-white border border-gray-200 rounded-xl overflow-hidden divide-y divide-gray-200 text-sm">
            {rows.map((m) => (
              <li key={m.id} className={`px-4 py-3.5 ${m.isMe ? ROW_MINE : ""}`}>
                <p className={`break-words text-gray-900 ${m.isMe ? "font-bold" : "font-medium"}`}>{m.name}</p>
                <p className="flex flex-wrap gap-x-3 text-gray-600">
                  {m.realName && <span className="min-w-0 break-words">{m.realName}</span>}
                  {m.email && <span className="min-w-0 break-words">{m.email}</span>}
                  {m.joined && <span>Joined {m.joined}</span>}
                </p>
              </li>
            ))}
          </ul>

          <div className="max-sm:hidden bg-white border border-gray-200 rounded-xl overflow-x-auto">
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
                {rows.map((m) => (
                  <tr key={m.id} className={m.isMe ? ROW_MINE : ""}>
                    <td className={`${TD} text-gray-900 break-words ${m.isMe ? "font-bold" : "font-medium"}`}>{m.name}</td>
                    <td className={`${TD} text-gray-600 break-words`}>{m.realName || "—"}</td>
                    <td className={`${TD} text-gray-600 whitespace-nowrap`}>{m.joined || "—"}</td>
                    {showEmails && <td className={`${TD} text-gray-600 whitespace-nowrap`}>{m.email}</td>}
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
