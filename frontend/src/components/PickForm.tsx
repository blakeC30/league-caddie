/**
 * PickForm — golfer selection form for a specific tournament.
 *
 * Shows the tournament's field filtered to exclude golfers the user has
 * already picked this season. Submits the pick via the API.
 */

import { useState } from "react";
import type { GolferInField, Pick } from "../api/endpoints";
import { BUTTON } from "../styles";
import { ClearableInput } from "./ClearableInput";
import { GolferCard } from "./GolferCard";

interface Props {
  field: GolferInField[];
  usedGolferIds: Set<string>; // golfer IDs already picked this season
  teedOffGolferIds: Set<string>; // golfer IDs whose Round 1 tee time has passed (in_progress tournaments only)
  existingPick?: Pick; // if the user already has a pick for this tournament
  onSubmit: (golferId: string) => Promise<void>;
  submitting: boolean;
  error?: string;
}

export function PickForm({
  field,
  usedGolferIds,
  teedOffGolferIds,
  existingPick,
  onSubmit,
  submitting,
  error,
}: Props) {
  const [selected, setSelected] = useState<string | null>(
    existingPick?.golfer_id ?? null
  );
  const [search, setSearch] = useState("");

  const filtered = field
    .filter((g) => g.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  // Null until the choice differs from the saved pick, so there is nothing to save.
  const choice = selected !== existingPick?.golfer_id ? field.find((g) => g.id === selected)?.name ?? null : null;
  const buttonLabel = submitting
    ? "Saving…"
    : choice === null
    ? existingPick ? "Choose another golfer" : "Choose a golfer"
    : `${existingPick ? "Change to" : "Pick"} ${choice}`;

  const errorNote = error && (
    <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-300 rounded-lg px-4 py-3">{error}</p>
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || choice === null) return;
    await onSubmit(selected);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Search */}
      <ClearableInput
        placeholder="Search golfers…"
        aria-label="Search golfers"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onClear={() => setSearch("")}
      />

      {/* Golfer list */}
      <div className="space-y-2 max-h-[480px] overflow-y-auto p-1 -mx-1">
        {filtered.length === 0 && (
          <p className="py-4 text-sm text-gray-600">No golfers match your search.</p>
        )}
        {filtered.map((g) => (
          <GolferCard
            key={g.id}
            golfer={g}
            selected={selected === g.id}
            alreadyUsed={usedGolferIds.has(g.id) && g.id !== existingPick?.golfer_id}
            alreadyTeedOff={teedOffGolferIds.has(g.id) && g.id !== existingPick?.golfer_id}
            onClick={() => setSelected(selected === g.id ? null : g.id)}
          />
        ))}
      </div>

      {errorNote && <div className="max-sm:hidden">{errorNote}</div>}

      {/* Desktop: inline button */}
      <button
        type="submit"
        disabled={choice === null || submitting}
        className={`${BUTTON} w-full max-sm:hidden`}
      >
        {buttonLabel}
      </button>

      {/* Mobile: sticky bar directly above the bottom tab nav (h-16 = 4rem). */}
      {choice !== null && (
        <div className="sm:hidden fixed left-0 right-0 bg-white border-t border-gray-200 px-4 py-3 space-y-3 z-40" style={{ bottom: "4rem" }}>
          {errorNote}
          <button
            type="submit"
            disabled={submitting}
            className={`${BUTTON} w-full`}
          >
            {buttonLabel}
          </button>
        </div>
      )}
      {/* Spacer to prevent content from being hidden behind the sticky bar on mobile */}
      {choice !== null && <div className="sm:hidden h-20" />}
    </form>
  );
}
