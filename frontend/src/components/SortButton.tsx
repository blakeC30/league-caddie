/**
 * SortButton — sortable column header button. Use `onGreen` inside a green table header, which sets its text size and weight.
 */

import type { ReactNode } from "react";
import { FOCUS, FOCUS_ON_GREEN } from "../styles";

export type SortDir = "asc" | "desc";

export interface SortButtonProps {
  label: ReactNode;
  active: boolean;
  dir: SortDir;
  onClick: () => void;
  align?: "left" | "right";
  onGreen?: boolean;
}

export function SortButton({ label, active, dir, onClick, align = "left", onGreen = false }: SortButtonProps) {
  const color = onGreen
    ? `${active ? "text-white" : "text-green-100 hover:text-white"} ${FOCUS_ON_GREEN}`
    : `text-sm ${active ? "text-green-800 font-semibold" : "text-gray-600 font-medium hover:text-gray-900"} ${FOCUS}`;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 min-h-11 rounded-lg transition-colors ${align === "right" ? "flex-row-reverse" : ""} ${color}`}
    >
      {label}
      <svg className="w-3 h-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
        {active && dir === "asc" ? (
          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 15.75 7.5-7.5 7.5 7.5" />
        ) : active && dir === "desc" ? (
          <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
        ) : (
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 15 12 18.75 15.75 15m-7.5-6L12 5.25 15.75 9" />
        )}
      </svg>
    </button>
  );
}
