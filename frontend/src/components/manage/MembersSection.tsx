import { useMemo, useState } from "react";
import type { LeagueMember, LeaguePurchaseStatus, User } from "../../api/endpoints";
import { ClearableInput } from "../ClearableInput";
import { useRemoveMember, useUpdateMemberRole } from "../../hooks/useLeague";
import { MembersListSkeleton } from "../Skeleton";
import { BUTTON_DANGER, BUTTON_SECONDARY, CARD, ROW_MINE, SECTION_TITLE, SECTION_LINK } from "../../styles";
import type { ConfirmModalState } from "./shared";

export interface MembersSectionProps {
  leagueId: string;
  members: LeagueMember[] | undefined;
  isLoading: boolean;
  isManager: boolean;
  currentUser: User | null;
  purchase: LeaguePurchaseStatus | null | undefined;
  onConfirm: (modal: ConfirmModalState) => void;
}

const PAGE_SIZE = 10;

export function MembersSection({
  leagueId,
  members,
  isLoading,
  isManager,
  currentUser,
  purchase,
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

  const memberLimit = purchase?.member_limit ?? 500;
  const fill = (members?.length ?? 0) / memberLimit;

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="flex items-center justify-between gap-4">
        <div>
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
        <ul className="border-y border-gray-200 divide-y divide-gray-200">
          {pagedMembers.map((m) => {
            const isMe = m.user_id === currentUser?.id;
            const isRowManager = m.role === "manager";
            const fullName = [m.user.first_name, m.user.last_name].filter(Boolean).join(" ");
            return (
              <li key={m.user_id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3.5 text-sm ${isMe ? ROW_MINE : ""}`}>
                <div className="flex-1 basis-60 min-w-0">
                  <p className={`${isMe ? "font-bold" : "font-medium"} text-gray-900 break-words`}>
                    {m.user.display_name}
                    {isMe && <span className="sr-only"> (you)</span>}
                    {isRowManager && <span className="ml-2 font-medium text-green-800">Manager</span>}
                  </p>
                  <p className="flex flex-wrap gap-x-3 text-gray-600">
                    {fullName && <span>{fullName}</span>}
                    <span className="min-w-0 break-words">{m.user.email}</span>
                  </p>
                </div>
                {membersEditing && !isMe && (
                  <div className="flex flex-wrap gap-2">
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
                          message: `${m.user.display_name} leaves right away and their picks this season are deleted. You can't undo this.`,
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
              </li>
            );
          })}
        </ul>
      )}

      {/* Pagination controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0}
            className={BUTTON_SECONDARY}
          >
            Previous
          </button>
          <span className="text-sm text-gray-600 text-center tabular-nums">
            {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, totalFiltered)} of {totalFiltered}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={page >= totalPages - 1}
            className={BUTTON_SECONDARY}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
