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
/** The main button on a dark green panel. */
export const BUTTON_ON_DARK = `inline-flex items-center justify-center min-h-11 px-5 bg-white hover:bg-gray-100 disabled:opacity-40 text-green-900 text-sm font-semibold rounded-lg transition-colors ${FOCUS_ON_GREEN}`;
/** Larger, for making this week's pick. On the league card and the dashboard. */
export const BUTTON_PICK = `inline-flex shrink-0 items-center justify-center min-h-12 px-6 bg-white hover:bg-gray-100 disabled:opacity-40 text-green-800 text-base font-bold rounded-lg shadow-md transition-colors ${FOCUS_ON_GREEN}`;
export const TEXT_LINK = `inline-flex items-center min-h-11 text-sm font-medium text-green-800 underline-offset-4 hover:underline rounded-lg ${FOCUS}`;
/** Beside a section title. Still 44px to tap, without pushing the title down. */
export const SECTION_LINK = `${TEXT_LINK} -my-2.5`;

export const INPUT = `w-full min-h-11 bg-white border border-gray-400 rounded-lg px-3 text-base text-gray-900 placeholder:text-gray-600 ${FOCUS}`;

/** Floating panel under a dropdown button, and one choice inside it. */
export const MENU = "bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden";
export const MENU_ITEM = `w-full min-h-11 px-4 py-2 flex items-center justify-between gap-3 text-left text-sm transition-colors ${FOCUS_INSET}`;

export const CARD = "bg-white border border-gray-200 rounded-xl p-5 sm:p-6";
/**
 * The member's own row, or their golfer's, in any table or list. The left line is an inset shadow so nothing
 * shifts. Safari doesn't draw shadows on a <tr>, so the first cell has it too.
 */
export const ROW_MINE = "bg-green-50 shadow-[inset_2px_0_0_var(--color-green-600)] [&>td:first-child]:shadow-[inset_2px_0_0_var(--color-green-600)]";
/** On <thead>; cells are `px-4 py-3 text-left font-medium`. */
export const TABLE_HEAD = "bg-green-800 text-white";
export const PAGE_TITLE = "font-display text-2xl sm:text-3xl font-bold text-gray-900";
export const SECTION_TITLE = "font-display text-lg leading-tight font-bold text-gray-900";

/** What a panel says about the member's golf: its background and text, and the main button to put on it. */
export const STATUS = {
  /** Still has to pick. */
  act: { panel: "bg-green-700 text-white", button: BUTTON_PICK },
  /** Their golfer, picked or playing. Also the playoff champion board. */
  golfer: { panel: "bg-green-700 text-white", button: BUTTON_ON_DARK },
  /** Season over and they won, with a `<Trophy place={1} />`. */
  won: { panel: "bg-green-900 text-white", button: BUTTON_ON_DARK },
  /** Season over, any other place. Second and third get a `<Trophy />` too. */
  over: { panel: "bg-green-900 text-white", button: BUTTON_ON_DARK },
  /** No pick, so it shows the tournament's leader or winner. */
  leader: { panel: "bg-green-700 text-white", button: BUTTON_ON_DARK },
  /** Missed week. */
  missed: { panel: "bg-green-700 text-white", button: BUTTON_ON_DARK },
  /** Not open yet. */
  soon: { panel: "bg-green-700 text-white", button: BUTTON_ON_DARK },
  /** Closed items that are not a season result. Also the title of dead-end pages. */
  rest: { panel: "bg-stone-200 text-gray-900", button: BUTTON },
};
