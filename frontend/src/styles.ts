/**
 * Class strings the pages share. They follow "Styling Conventions" in frontend/CLAUDE.md.
 *
 * Don't add a second utility for the same property (`${BUTTON} px-8`): the stylesheet order decides which one wins.
 * Responsive variants are fine (`${BUTTON} w-full max-sm:hidden`).
 */

export const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800";
export const FOCUS_ON_GREEN = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
/** For rows inside a scrolling or clipped box, where an outer outline would be cut off. */
export const FOCUS_INSET = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-green-800";

export const BUTTON = `inline-flex items-center justify-center min-h-11 px-5 bg-green-800 hover:bg-green-900 disabled:opacity-40 text-white text-sm font-semibold rounded-lg transition-colors ${FOCUS}`;
export const BUTTON_SECONDARY = `inline-flex items-center justify-center min-h-11 px-5 bg-white border border-gray-300 hover:border-gray-500 disabled:opacity-40 text-gray-800 text-sm font-medium rounded-lg transition-colors ${FOCUS}`;
export const BUTTON_DANGER = `inline-flex items-center justify-center min-h-11 px-5 border border-red-300 hover:bg-red-50 disabled:opacity-40 text-red-700 text-sm font-semibold rounded-lg transition-colors ${FOCUS}`;
export const TEXT_LINK = `inline-flex items-center min-h-11 text-sm font-medium text-green-800 underline-offset-4 hover:underline rounded-lg ${FOCUS}`;

export const INPUT = `w-full min-h-11 bg-white border border-gray-400 rounded-lg px-3 text-base sm:text-sm text-gray-900 placeholder:text-gray-600 ${FOCUS}`;

/** Floating panel under a dropdown button, and one choice inside it. */
export const MENU = "bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden";
export const MENU_ITEM = `w-full min-h-11 px-4 py-2 flex items-center justify-between gap-3 text-left text-sm transition-colors ${FOCUS_INSET}`;

export const CARD = "bg-white border border-gray-200 rounded-xl p-5 sm:p-6";
/** On <thead>; cells are `px-4 py-2.5 text-left font-medium`. */
export const TABLE_HEAD = "bg-green-900 text-white";
export const PAGE_TITLE = "text-2xl sm:text-3xl font-semibold text-gray-900";
export const SECTION_TITLE = "text-lg font-semibold text-gray-900";
