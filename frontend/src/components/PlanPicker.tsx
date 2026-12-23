/**
 * PlanPicker — the four plans as a list to choose from, for a new league and for its next season.
 */

import type { PricingTier } from "../api/endpoints";

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

interface Props {
  tiers: PricingTier[];
  selected: string;
  onSelect: (tier: string) => void;
  labelledBy: string;
  /** People already in the league. A plan too small for them can't be chosen. */
  members?: number;
}

export function PlanPicker({ tiers, selected, onSelect, labelledBy, members = 0 }: Props) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="space-y-2">
      {tiers.map((tier) => {
        const extra = members - tier.member_limit;
        const tooSmall = extra > 0;
        return (
          <label
            key={tier.tier}
            className={`flex items-center gap-2 sm:gap-3 rounded-lg border px-3 sm:px-4 py-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-green-800 ${
              tooSmall ? "border-gray-200 bg-gray-50"
              : selected === tier.tier ? "border-green-800 ring-1 ring-green-800 cursor-pointer"
              : "border-gray-300 hover:border-gray-500 cursor-pointer"
            }`}
          >
            <input
              type="radio"
              name="plan"
              value={tier.tier}
              checked={selected === tier.tier}
              disabled={tooSmall}
              onChange={() => onSelect(tier.tier)}
              className="h-4 w-4 shrink-0 accent-green-800 outline-none"
            />
            <span className="flex-1 min-w-0">
              <span className={`block text-sm font-semibold capitalize ${tooSmall ? "text-gray-600" : "text-gray-900"}`}>{tier.tier}</span>
              <span className="block text-sm text-gray-600">Up to {tier.member_limit.toLocaleString()} members</span>
              {tooSmall && <span className="block text-sm text-gray-900">Remove {extra.toLocaleString()} to fit</span>}
            </span>
            <span className="text-right tabular-nums">
              <span className={`block font-display text-lg font-bold leading-tight ${tooSmall ? "text-gray-600" : "text-gray-900"}`}>{dollars(tier.amount_cents)}</span>
              <span className="block text-sm text-gray-600">as low as {dollars(tier.amount_cents / tier.member_limit)} each</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}
