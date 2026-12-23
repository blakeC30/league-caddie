import { useMemo, useState } from "react";
import type { LeagueMember, LeaguePurchaseStatus, User } from "../../api/endpoints";
import { ClearableInput } from "../ClearableInput";
import { useRemoveMember, useUpdateMemberRole } from "../../hooks/useLeague";
import { MembersListSkeleton } from "../Skeleton";
import { BUTTON_DANGER, BUTTON_SECONDARY, CARD, ROW_MINE, SECTION_LINK, SECTION_TITLE, TABLE, TABLE_HEAD } from "../../styles";
import type { ConfirmModalState } from "./shared";

export interface MembersSectionProps {
  leagueId: string;
  members: LeagueMember[] | undefined;
  isLoading: boolean;
  isManager: boolean;
  currentUser: User | null;
  purchase: LeaguePurchaseStatus | null | undefined;
  /** Removing someone then keeps their picks and results. */
  seasonOver: boolean;
  onConfirm: (modal: ConfirmModalState) => void;
}

const PAGE_SIZE = 25;

export function MembersSection({
  leagueId,
  members,
  isLoading,
  isManager,
  currentUser,
  purchase,
  seasonOver,
  onConfirm,
}: MembersSectionProps) {
  const updateRole = useUpdateMemberRole(leagueId);
  const removeMember = useRemoveMember(leagueId);
  const [membersEditing, setMembersEditing] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  // Sort: managers first, then alphabetical. Filter by search.
  const filteredMembers = useMemo(() => {
    const sorted = [...(members ?? [])].sort((a, b) => {
      if (a.role === "manager" && b.role !== "manager") return -1;
      if (b.role === "manager" && a.role !== "manager") return 1;
      return a.user.display_name
        .trim()
        .localeCompare(b.user.display_name.trim(), undefined, { sensitivity: "base" });
    });
    if (!search.trim()) return sorted;
    const q = search.trim().toLowerCase();
    return sorted.filter(
      (m) =>
        m.user.display_name.toLowerCase().includes(q) ||
        m.user.first_name.toLowerCase().includes(q) ||
        m.user.last_name.toLowerCase().includes(q) ||
        m.user.email.toLowerCase().includes(q),
    );
  }, [members, search]);

  const totalFiltered = filteredMembers.length;
  const totalPages = Math.ceil(totalFiltered / PAGE_SIZE);
  const pagedMembers = filteredMembers.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  // Reset page when search changes
  const handleSearchChange = (val: string) => {
    setSearch(val);
    setPage(0);
  };

  // The buttons need the room while editing, so the narrower screens drop the other columns.
  const nameCell = membersEditing ? "hidden lg:table-cell" : "";
  const detailCell = membersEditing ? "hidden sm:table-cell" : "";

  const memberLimit = purchase?.member_limit ?? 500;
  const fill = (members?.length ?? 0) / memberLimit;

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className={SECTION_TITLE}>Members</h2>
          {members && purchase && (
            <p className={`text-sm tabular-nums ${fill >= 1 ? "text-red-700" : fill >= 0.8 ? "font-semibold text-gray-900" : "text-gray-600"}`}>
              {members.length} of {memberLimit} places used
            </p>
          )}
        </div>
        {isManager && (
          <button
            type="button"
            aria-label={membersEditing ? "Done editing members" : "Edit members"}
            onClick={() => setMembersEditing(!membersEditing)}
            className={SECTION_LINK}
          >
            {membersEditing ? "Done" : "Edit"}
          </button>
        )}
      </div>

      {/* Search — only shown when there are enough members to warrant it */}
      {(members?.length ?? 0) > 10 && (
        <ClearableInput
          placeholder="Search members"
          aria-label="Search members"
          value={search}
          onChange={(e) => handleSearchChange(e.target.value)}
          onClear={() => handleSearchChange("")}
        />
      )}

      {updateRole.isError && (
        <p role="alert" className="text-sm text-red-700">The role wasn't changed. Try again.</p>
      )}
      {removeMember.isError && (
        <p role="alert" className="text-sm text-red-700">The member wasn't removed. Try again.</p>
      )}

      {isLoading ? (
        <MembersListSkeleton />
      ) : pagedMembers.length === 0 ? (
        <p className="text-sm text-gray-600">
          {search ? "No members match your search." : "No members yet."}
        </p>
      ) : (
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          {/* Phones scroll the table sideways */}
          <div className="overflow-x-auto">
            <table className={`${TABLE} ${membersEditing ? "" : "min-w-[640px]"}`}>
              <thead className={TABLE_HEAD}>
                <tr>
                  <th className="text-left">Display name</th>
                  <th className={`text-left ${nameCell}`}>First name</th>
                  <th className={`text-left ${nameCell}`}>Last name</th>
                  <th className={`text-left ${detailCell}`}>Email</th>
                  <th className={`text-left ${detailCell}`}>Role</th>
                  {membersEditing && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {pagedMembers.map((m) => {
                  const isMe = m.user_id === currentUser?.id;
                  const isRowManager = m.role === "manager";
                  return (
                    <tr key={m.user_id} className={isMe ? ROW_MINE : ""}>
                      <td className={`py-3.5 text-gray-900 break-words ${isMe ? "font-bold" : "font-medium"}`}>
                        {m.user.display_name}
                        {isMe && <span className="sr-only"> (you)</span>}
                      </td>
                      <td className={`py-3.5 text-gray-700 ${nameCell}`}>{m.user.first_name || "—"}</td>
                      <td className={`py-3.5 text-gray-700 ${nameCell}`}>{m.user.last_name || "—"}</td>
                      <td className={`py-3.5 text-gray-600 ${membersEditing ? "break-all" : "whitespace-nowrap"} ${detailCell}`}>{m.user.email}</td>
                      <td className={`py-3.5 ${isRowManager ? "font-semibold text-green-800" : "text-gray-600"} ${detailCell}`}>
                        {isRowManager ? "Manager" : "Member"}
                      </td>
                      {membersEditing && (
                        <td className="py-2">
                          {!isMe && (
                            <div className="flex flex-col sm:flex-row sm:justify-end gap-2 whitespace-nowrap">
                              <button
                                type="button"
                                aria-label={isRowManager ? `Remove manager role from ${m.user.display_name}` : `Make ${m.user.display_name} a manager`}
                                onClick={() =>
                                  onConfirm({
                                    title: isRowManager ? "Remove manager role?" : `Make ${m.user.display_name} a manager?`,
                                    message: isRowManager
                                      ? `${m.user.display_name} stays in the league as a member.`
                                      : "They will be able to manage members, settings and the schedule.",
                                    confirmLabel: isRowManager ? "Remove role" : "Make manager",
                                    onConfirm: () => updateRole.mutate({ userId: m.user_id, role: isRowManager ? "member" : "manager" }),
                                  })
                                }
                                disabled={updateRole.isPending}
                                className={BUTTON_SECONDARY}
                              >
                                {updateRole.isPending ? "Updating…" : isRowManager ? "Remove manager role" : "Make manager"}
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove ${m.user.display_name} from the league`}
                                onClick={() =>
                                  onConfirm({
                                    title: `Remove ${m.user.display_name}?`,
                                    message: seasonOver
                                      ? `${m.user.display_name} won't be in the next season. Their results so far are kept.`
                                      : `${m.user.display_name} leaves right away and their picks this season are deleted. You can't undo this.`,
                                    confirmLabel: "Remove",
                                    danger: true,
                                    onConfirm: () => removeMember.mutate(m.user_id),
                                  })
                                }
                                disabled={removeMember.isPending}
                                className={BUTTON_DANGER}
                              >
                                {removeMember.isPending ? "Removing…" : "Remove"}
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between sm:justify-center gap-4 border-t border-gray-200 bg-gray-50 px-3 sm:px-5 py-3">
              <button type="button" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0} className={BUTTON_SECONDARY}>
                Previous
              </button>
              <span className="text-sm text-gray-600 text-center tabular-nums">
                {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalFiltered)} of {totalFiltered}
              </span>
              <button type="button" onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1} className={BUTTON_SECONDARY}>
                Next
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
