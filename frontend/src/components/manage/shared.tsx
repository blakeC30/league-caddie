/**
 * Shared components and constants used across ManageLeague sub-sections.
 */

import { useEffect, useId, useRef, useState } from "react";
import { useDropdownDirection } from "../../hooks/useDropdownDirection";
import { INPUT, MENU, MENU_ITEM } from "../../styles";

// ---------------------------------------------------------------------------
// Custom dropdown — matches the Leaderboard tournament picker style
// ---------------------------------------------------------------------------

export interface DropdownOption {
  value: string;
  label: string;
  badge?: string;
  badgeColor?: string;
}

export function DropdownSelect({
  label,
  value,
  onChange,
  placeholder,
  options,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  options: DropdownOption[];
  disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropDir = useDropdownDirection(ref, open);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch("");
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const selected = options.find((o) => o.value === value);
  const filtered = search
    ? options.filter((o) => o.label.toLowerCase().includes(search.toLowerCase()))
    : options;

  return (
    <div
      ref={ref}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          setSearch("");
          triggerRef.current?.focus();
        }
      }}
    >
      <span id={`${id}-label`} className="block mb-1 text-sm font-medium text-gray-900">{label}</span>
      <button
        ref={triggerRef}
        id={`${id}-button`}
        type="button"
        aria-labelledby={`${id}-label ${id}-button`}
        onClick={() => { if (!disabled) { setOpen((o) => !o); setSearch(""); } }}
        aria-expanded={open}
        aria-disabled={disabled}
        className={`${INPUT} flex items-center gap-2 text-left transition-colors ${
          disabled ? "cursor-not-allowed opacity-60" : "hover:border-gray-600 cursor-pointer"
        }`}
      >
        <span className="flex-1 truncate">
          {selected ? selected.label : <span className="text-gray-600">{placeholder}</span>}
        </span>
        <svg
          className={`h-4 w-4 text-gray-600 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && !disabled && (
        <div className={`${MENU} absolute left-0 right-0 z-20 ${dropDir === "up" ? "bottom-full mb-1" : "top-full mt-1"}`}>
          {/* Search input — filters the list, value is never submitted directly */}
          <div className="p-2 border-b border-gray-200">
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search…"
              aria-label={`Search: ${label}`}
              className={INPUT}
            />
          </div>
          <div className="max-h-56 overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="px-4 py-3 text-sm text-gray-600">No results.</p>
            ) : (
              filtered.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => { onChange(opt.value); setOpen(false); setSearch(""); }}
                  className={`${MENU_ITEM} ${
                    opt.value === value ? "bg-green-50 text-green-900 font-medium" : "hover:bg-gray-50 text-gray-900"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {opt.badge && (
                    <span className={`text-xs shrink-0 font-medium px-2 py-0.5 rounded-full ${opt.badgeColor ?? "bg-gray-100 text-gray-700"}`}>
                      {opt.badge}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Confirm modal types — shared across sections
// ---------------------------------------------------------------------------

export interface ConfirmModalState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}
