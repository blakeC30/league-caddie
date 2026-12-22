/**
 * Constants used across ManageLeague sub-sections.
 */

import { FOCUS } from "../../styles";

// Tier definitions — prices must match backend PRICING_TIERS
export const TIER_ORDER: Record<string, number> = { starter: 1, standard: 2, pro: 3, elite: 4 };

// Number of playoff tournament rounds required for each bracket size.
export const REQUIRED_ROUNDS: Record<number, number> = { 2: 1, 4: 2, 8: 3, 16: 4, 32: 4 };

/** One button in a row of choices. Pair it with `aria-pressed`. */
export function choiceClass(selected: boolean): string {
  return `inline-flex items-center justify-center min-h-11 min-w-11 px-3 text-sm font-medium border rounded-lg transition-colors disabled:opacity-40 ${FOCUS} ${
    selected ? "bg-green-800 border-green-800 text-white" : "bg-white border-gray-300 hover:border-gray-500 text-gray-800"
  }`;
}
