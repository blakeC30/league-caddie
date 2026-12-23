/**
 * GolferCard — one golfer in the pick form.
 * Can't be chosen when `usedAt` says where you already used them.
 */

import type { Golfer } from "../api/endpoints";
import { FOCUS } from "../styles";
import { GolferAvatar } from "./GolferAvatar";

interface Props {
  golfer: Golfer;
  selected: boolean;
  /** "the Masters Tournament", when already used this season. */
  usedAt?: string;
  onClick: () => void;
}

export function GolferCard({ golfer, selected, usedAt, onClick }: Props) {
  const row = "w-full min-h-16 flex items-center gap-4 rounded-lg px-4 py-2 text-left border";
  const detail = usedAt ? `Used at ${usedAt}` : golfer.country;
  const content = (
    <>
      <GolferAvatar pgaTourId={golfer.pga_tour_id} name={golfer.name} muted={!!usedAt} className="size-12" />
      <span className="flex-1 min-w-0">
        <span className={`block font-semibold ${usedAt ? "text-gray-600" : "text-gray-900"}`}>{golfer.name}</span>
        {detail && <span className="block text-sm text-gray-600">{detail}</span>}
      </span>
      {selected && <span className="text-sm font-semibold text-green-800">Selected</span>}
    </>
  );

  if (usedAt) return <div className={`${row} border-gray-200 bg-gray-100`}>{content}</div>;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`${row} bg-white transition-colors ${FOCUS} ${
        selected ? "border-green-700 ring-2 ring-green-700" : "border-gray-200 hover:border-gray-500"
      }`}
    >
      {content}
    </button>
  );
}
