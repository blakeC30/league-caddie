import { useRef, useEffect, useState, useMemo } from "react";
import { useDropdownDirection } from "../../hooks/useDropdownDirection";
import type { LeagueMember } from "../../api/endpoints";
import { INPUT, MENU, MENU_ITEM } from "../../styles";

export interface MemberDropdownProps {
  approvedMembers: LeagueMember[];
  viewingUserId: string | null;
  onSelectUser: (userId: string) => void;
}

const VISIBLE_LIMIT = 50;

export function MemberDropdown({ approvedMembers, viewingUserId, onSelectUser }: MemberDropdownProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dropDir = useDropdownDirection(dropdownRef, open);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
        setDebouncedSearch("");
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Debounce search input — avoids filtering 500 members on every keystroke
  useEffect(() => {
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedSearch(search), 150);
    return () => clearTimeout(debounceRef.current);
  }, [search]);

  const sortedMembers = useMemo(
    () => [...approvedMembers].sort((a, b) =>
      a.user.display_name
        .trim()
        .localeCompare(b.user.display_name.trim(), undefined, { sensitivity: "base" })
    ),
    [approvedMembers],
  );

  const viewingMember = sortedMembers.find((m) => m.user_id === viewingUserId);

  const filteredMembers = useMemo(() => {
    const filtered = debouncedSearch
      ? sortedMembers.filter((m) =>
          m.user.display_name.toLowerCase().includes(debouncedSearch.toLowerCase())
        )
      : sortedMembers;
    return filtered.slice(0, VISIBLE_LIMIT);
  }, [sortedMembers, debouncedSearch]);

  const totalMatches = useMemo(() => {
    if (!debouncedSearch) return sortedMembers.length;
    return sortedMembers.filter((m) =>
      m.user.display_name.toLowerCase().includes(debouncedSearch.toLowerCase())
    ).length;
  }, [sortedMembers, debouncedSearch]);

  return (
    <div
      ref={dropdownRef}
      className="relative w-full sm:w-64"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          setSearch("");
          setDebouncedSearch("");
          triggerRef.current?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() => { setOpen((o) => !o); setSearch(""); setDebouncedSearch(""); }}
        aria-expanded={open}
        className={`${INPUT} flex items-center gap-2 hover:border-gray-600 transition-colors`}
      >
        <span className="text-gray-600">Showing</span>
        <span className="flex-1 text-left truncate">
          {viewingMember ? viewingMember.user.display_name : "Select a member…"}
        </span>
        <svg
          className={`h-4 w-4 text-gray-600 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          fill="none" stroke="currentColor" viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className={`${MENU} absolute left-0 w-full z-10 ${dropDir === "up" ? "bottom-full mb-1" : "top-full mt-1"}`}>
          <div className="p-2 border-b border-gray-200">
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search members…"
              aria-label="Search members"
              className={INPUT}
            />
          </div>
          <div className="max-h-64 overflow-y-auto">
            {filteredMembers.length === 0 ? (
              <p className="px-4 py-3 text-sm text-gray-600">No results.</p>
            ) : (
              <>
                {filteredMembers.map((m) => (
                  <button
                    key={m.user_id}
                    type="button"
                    onClick={() => {
                      onSelectUser(m.user_id);
                      setOpen(false);
                      setSearch("");
                      setDebouncedSearch("");
                    }}
                    className={`${MENU_ITEM} ${
                      m.user_id === viewingUserId ? "bg-stone-100 font-semibold text-gray-900" : "hover:bg-gray-50 text-gray-900"
                    }`}
                  >
                    <span className="truncate">{m.user.display_name}</span>
                  </button>
                ))}
                {totalMatches > VISIBLE_LIMIT && (
                  <p className="px-4 py-2 text-sm text-gray-600 border-t border-gray-200">
                    Showing {VISIBLE_LIMIT} of {totalMatches}. Type to narrow the list.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
