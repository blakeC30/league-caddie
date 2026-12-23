# Fantasy Golf Frontend

React + TypeScript + Vite app. See the root `CLAUDE.md` for project-wide rules and domain logic.

## Tech

- **React 18** + **TypeScript** + **Vite**
- **Tailwind CSS** — utility-first, no component library
- **Zustand** (`src/store/authStore.ts`) — auth state only (token + user), never localStorage
- **React Query / TanStack Query** — all server state
- **React Router v6** — file-based page components, `useParams` for `:leagueId`
- **Axios** (`src/api/client.ts`) — configured instance with JWT + refresh interceptors

## Directory Structure

```
src/
├── api/
│   ├── client.ts       # Axios instance — DO NOT import axios directly elsewhere
│   └── endpoints.ts    # All typed API functions + TypeScript interfaces
├── styles.ts           # Shared class strings: BUTTON, INPUT, CARD, TABLE, TABLE_HEAD, FOCUS… Use these before writing your own
├── store/
│   └── authStore.ts    # Zustand: { token, user, setAuth, setToken, clearAuth }
├── hooks/
│   ├── useAuth.ts      # Auth actions (login, register, logout, session bootstrap)
│   ├── useLeague.ts    # League, membership, join, schedule and season hooks, plus useIsManager(leagueId): use it for every manager check
│   ├── usePick.ts      # Tournaments, picks, standings hooks
│   └── usePlayoff.ts   # Playoff config, bracket, draft, pod, preferences hooks, plus usePlayoffMatch ("Semifinal against Chris A.")
├── pages/
│   ├── Welcome.tsx         # Public landing page — shown at / for unauthenticated visitors
│   ├── Login.tsx
│   ├── Register.tsx
│   ├── ForgotPassword.tsx  # Request password reset email (public)
│   ├── ResetPassword.tsx   # Set new password via reset token from URL (public)
│   ├── Leagues.tsx         # Post-login landing: league cards, start or join a league
│   ├── CreateLeague.tsx    # Start a league: name, plan, rules, schedule, then Stripe checkout
│   ├── Dashboard.tsx       # Per-league home — a board for this week or the finished season, then standings
│   ├── MakePick.tsx        # Golfer selection form for upcoming tournament
│   ├── Picks.tsx            # Season total board + list of picks
│   ├── Standings.tsx        # Full standings table with tournament breakdown; the line under the title is "After the <tournament>" or the playoff format
│   ├── ManageLeague.tsx    # Manager panel — invite, settings, members, schedule, playoff config (auto-uses last N future tournaments as playoff rounds)
│   ├── LeagueRules.tsx     # Read-only rules + league config view (all members) — shows league settings + game rules; playoffs section shown only when enabled
│   ├── PlayoffBracket.tsx  # Bracket, champion board and match window (rankings are made in MakePick)
│   ├── TournamentDetail.tsx # Tournament leaderboard with per-round data, pick distribution chart
│   ├── JoinLeague.tsx      # Invite-link landing page (auth gate + confirm form)
│   ├── Roster.tsx          # League member roster — striped table (scrolls sideways on phones): display name, first name, last name, role, join date, email (manager)
│   ├── Settings.tsx        # User account settings — display name, first/last name, league membership
│   ├── BillingSuccess.tsx  # Post-Stripe success page — standalone (no Layout), reads ?session_id & ?league_id, plus ?new=1 for a new league or ?season=YEAR for a next season
│   ├── BillingCanceled.tsx # Post-Stripe cancel page — standalone (no Layout), reads ?league_id
│   ├── PrivacyPolicy.tsx   # Public legal page — standalone (no Layout)
│   ├── TermsOfService.tsx  # Public legal page — standalone (no Layout)
│   ├── NotFound.tsx        # Any unknown address
│   └── PlatformAdmin.tsx   # Platform admin only — data sync trigger
├── components/
│   ├── Layout.tsx              # Auth-guarded shell — top bar (page links, a thin line, then the account icon and Sign out), mobile bottom tab bar, auth gate; leaves a league for /leagues only on a 403 or 404
│   ├── AuthCard.tsx            # Green page frame for pages outside Layout (sign-in, join, billing, 404), plus AuthField and AuthError
│   ├── LeagueCard.tsx          # League card on Leagues page (rank, points, tournament info)
│   ├── PickForm.tsx            # Golfer selection (used by MakePick)
│   ├── GolferCard.tsx          # Selectable golfer row inside PickForm
│   ├── GolferAvatar.tsx        # Golfer photo in a circle, any size; falls back to initials
│   ├── StandingsTable.tsx      # Standings table (used by Dashboard + Leaderboard)
│   ├── TitleStrip.tsx          # Green strip: name, Live or Final, dates, purse, points. Alone on the tournament and pick pages, on top of a Board
│   ├── ClearableInput.tsx      # Search box with a clear button
│   ├── CourseArt.tsx          # Landing page artwork (hole, prize money fairways) and all of its motion
│   ├── FlagIcon.tsx            # Golf flag SVG icon used in nav and empty states
│   ├── Skeleton.tsx            # Skeleton loading components for all major pages
│   ├── SortButton.tsx          # Sortable column header button (`onGreen` in table headers)
│   ├── Board.tsx               # Green strip, white middle, green strip with one button (dashboard, pick page messages)
│   ├── Medal.tsx               # A rank in the standings; a small colored circle for the top three
│   ├── Trophy.tsx              # Gold, silver or bronze trophy (`place`) in a white circle
│   ├── LoadError.tsx           # "We couldn't load …" card with Try again; use it whenever a query has isError
│   ├── StatCard.tsx            # One number and its label, no box of its own
│   ├── Spinner.tsx             # Fallback loading spinner (secondary pages)
│   ├── ErrorBoundary.tsx       # React error boundary wrapper
│   ├── Toaster.tsx             # Toast notification system
│   ├── Modal.tsx              # Window over the page, built on <dialog> (focus, Escape and backdrop close handled)
│   ├── PlayoffBracketCard.tsx  # One playoff match; the landing page is its only user
│   ├── PlanPicker.tsx          # The four plans as radio buttons (new league, next season)
│   ├── RenewalCard.tsx         # "Start the 2027 season" on Dashboard and Manage; empty until the season is over
│   ├── PlanRequired.tsx       # Shown instead of a league page while the league has no paid plan. Finds the member's role itself. Every page whose data returns 402 needs it, including Roster and Rules
│   ├── PlayoffPreferenceEditor.tsx # Reusable ranked preference list editor (supports team events)
│   ├── picks/                  # Pick-related sub-components
│   │   ├── PicksTable.tsx      # Season pick history cards with sort/filter
│   │   ├── SeasonTotalCard.tsx  # Season total on green; below it on white, one bar per tournament (green points, gray missed cut, red no pick; hover, focus or tap shows the pick) and four stats
│   │   └── MemberDropdown.tsx   # Member selector for viewing other members' picks
│   ├── leaderboard/            # Leaderboard sub-components
│   │   ├── StandingsTr.tsx      # Standings table row
│   │   ├── scores.ts            # Score, place and scorecard wording and colors
│   │   ├── PickBarChart.tsx     # Pick distribution bar chart
│   │   ├── TournamentPicksSection.tsx # Tournament picks breakdown
│   │   └── PlayoffRoundBreakdown.tsx  # Playoff round summary
│   └── manage/                 # ManageLeague sub-components
│       ├── LeagueSettingsSection.tsx
│       ├── MembersSection.tsx
│       ├── JoinRequestsSection.tsx
│       ├── InviteLinkSection.tsx
│       ├── TournamentScheduleSection.tsx
│       ├── MultiplierPicker.tsx # 1×, 1.5×, 2× buttons, also used by CreateLeague
│       ├── PlayoffConfigSection.tsx
│       ├── LeaguePlanSection.tsx
│       ├── RevisePickSection.tsx
│       ├── SendEmailSection.tsx
│       └── DangerZoneSection.tsx
└── App.tsx                 # Route definitions
```

## Routes

```
/                               → Welcome (public landing page; redirects to /leagues if already authenticated)
/login                          → Login (public)
/register                       → Register (public)
/forgot-password                → ForgotPassword (public — request reset email)
/reset-password?token=<tok>     → ResetPassword (public — set new password; token from email link)
/join/:inviteCode               → JoinLeague (public, but redirects to login if unauthenticated)
/billing/success                → BillingSuccess (public — standalone; ?session_id & ?league_id)
/billing/canceled               → BillingCanceled (public — standalone; ?league_id)
/privacy                        → PrivacyPolicy (public — standalone, no Layout)
/terms                          → TermsOfService (public — standalone, no Layout)
/leagues                        → Leagues (auth required)
/leagues/new                    → CreateLeague (auth required — create a new league with schedule)
/leagues/:leagueId              → Dashboard
/leagues/:leagueId/pick         → MakePick
/leagues/:leagueId/picks        → Picks
/leagues/:leagueId/tournaments/:tournamentId → TournamentDetail
/leagues/:leagueId/roster       → Roster (all members — name, email, join date table)
/leagues/:leagueId/standings     → Standings
/leagues/:leagueId/rules        → LeagueRules (all members — read-only rules + league config)
/leagues/:leagueId/manage       → ManageLeague (manager only — settings, members, schedule, playoff config)
/leagues/:leagueId/playoff      → PlayoffBracket (all members — bracket view, pod draft, preferences)
/settings                       → Settings (auth required — display name, first/last name, leagues)
/admin                          → PlatformAdmin (platform admin only)
/*                              → NotFound
```

**Past seasons**: `?season=2026` on Dashboard, Picks, Standings, Roster and tournament pages shows that year, read-only. Layout adds a strip with the way back and hides Manage. The hooks read it with `useSeason()` and put it in their query key. Build links between those pages with `useLeagueLink(leagueId)("/picks")`, which keeps the season; a plain `/leagues/:id/…` link goes back to the current one. People who left a league can only open it with `?season=`, and get an empty `invite_code`.

**Welcome page auth pattern**: `Welcome.tsx` reads `useAuthStore` directly (not `useAuth`) to avoid triggering session bootstrap on a public page. If a token is in memory, it redirects immediately to `/leagues`.

## React Query Cache Keys

Always use these exact key shapes — mismatches cause stale data. Keys marked † end with the season from `useSeason()` (undefined for the current one); invalidate them without it.

| Key | Hook |
|-----|------|
| `["leagueSummaries"]` | `useLeagueSummaries()` — batch summary for Leagues page; invalidated alongside `myLeagues` |
| `["myLeagues"]` | `useMyLeagues()` |
| `["league", leagueId]` † | `useLeague(leagueId)` |
| `["leagueMembers", leagueId]` | `useLeagueMembers(leagueId)` |
| `["roster", leagueId]` † | `useRoster(leagueId)` |
| `["leagueTournaments", leagueId]` † | `useLeagueTournaments(leagueId)` |
| `["pendingRequests", leagueId]` | `usePendingRequests(leagueId)` |
| `["myRequests"]` | `useMyRequests()` |
| `["myPicks", leagueId]` † | `useMyPicks(leagueId)` |
| `["allPicks", leagueId, userId\|"all"]` † | `useAllPicks(leagueId)` |
| `["standings", leagueId]` † | `useStandings(leagueId)` |
| `["tournaments", status\|"all", year]` | `useTournaments(status?, year?)` — scheduled and live: any year. All others: this year unless `year` is given (null waits). Use `league.season_year` for a league's schedule |
| `["pastSeasons", leagueId]` | `usePastSeasons(leagueId)` |
| `["pastLeagues"]` | `usePastLeagues()` — seasons played in leagues the user left |
| `["renewal", leagueId]` | `useRenewal(leagueId)` — is the season over, can the next one start; invalidated when members change |
| `["tournamentField", tournamentId]` | `useTournamentField(tournamentId)` |
| `["joinPreview", inviteCode]` | `useJoinPreview(inviteCode)` |
| `["playoffConfig", leagueId]` † | `usePlayoffConfig(leagueId)` |
| `["playoffBracket", leagueId]` † | `useBracket(leagueId)` — auto-refetches every 60s while active |
| `["playoffPod", leagueId, podId]` | `usePodDetail(leagueId, podId)` |
| `["playoffDraftStatus", leagueId, podId]` | `usePodDraftStatus(leagueId, podId)` — polls every 30s while drafting |
| `["playoffPreferences", leagueId, podId]` | `useMyPreferences(leagueId, podId)` |
| `["tournamentLeaderboard", tournamentId]` | `useTournamentLeaderboard(tournamentId)` — invalidated by sync-status polling, no self-refetch |
| `["tournamentSyncStatus", tournamentId]` | `useTournamentSyncStatus(tournamentId)` — polls every 30s when in_progress; on `last_synced_at` change, invalidates `tournamentLeaderboard` |
| `["leaguePurchase", leagueId]` | `useLeaguePurchase(leagueId)` — season pass purchase status; invalidated on BillingSuccess |
| `["leagueEmails", leagueId]` | `useLeagueEmails(leagueId)` — manager-sent email history (last 20); invalidated on send |
| `["stripePricing"]` | `stripeApi.getPricing()` — public pricing tiers; fetched where plans are shown |

## API Conventions

- **Never import axios directly** — always use `src/api/client.ts`
- All API functions live in `src/api/endpoints.ts`, grouped by domain (`authApi`, `leaguesApi`, `picksApi`, `stripeApi`, etc.)
- `stripeApi.getPricing()` → `GET /stripe/pricing` (public — no auth)
- `stripeApi.createCheckoutSession(leagueId, tier, "upgrade" | "renew"?)` → `POST /stripe/create-checkout-session` → `{url}` (manager auth); redirect to `url`
- `authApi.forgotPassword(email)` → `POST /auth/forgot-password` — always resolves 200; catch is for network errors only
- `authApi.resetPassword(token, new_password)` → `POST /auth/reset-password` — returns `TokenResponse`; 400 = invalid/expired token
- All functions return unwrapped data (not the Axios response object)
- TypeScript interfaces in `endpoints.ts` mirror backend Pydantic schemas
- On 401, the Axios interceptor silently refreshes via the httpOnly cookie, then retries. If refresh fails, it clears auth and redirects to `/login` (skips redirect from public pages to avoid loops)

### `LeagueTournamentOut` notable fields

| Field | Type | Notes |
|---|---|---|
| `effective_multiplier` | `number` | League-level override or global tournament multiplier (e.g. `2.0` for majors) |
| `all_r1_teed_off` | `boolean` | `true` when status is `in_progress` AND every Round 1 tee time has already passed. When `true` and the member has no pick, the pick window is permanently closed — hide the pick button and show "You missed this one" instead. |

### `GolferInField` — field endpoint type

`GET /tournaments/{id}/field` returns `GolferInField[]` (not plain `Golfer[]`). `GolferInField` extends `Golfer` with:

| Field | Type | Notes |
|---|---|---|
| `tee_time` | `string \| null` | ISO datetime string (UTC). `null` when tee times haven't been assigned yet. Used by `MakePick` to compute `teedOffGolferIds` when `tournament.status === "in_progress"`. |

**Teed-off filter pattern** (in `MakePick.tsx`): golfers with a `tee_time` in the past are removed from the list before it goes to `PickForm`. The existing pick is always exempt, so the member can still see their current selection. Golfers used earlier stay in the list, disabled, with the tournament they were used in.

## Auth Pattern

- `useAuth()` (from `src/hooks/useAuth.ts`) — the only hook components should call for auth
- `useAuthStore` (Zustand) — internal; don't call directly from pages/components
- Layout and the expired-session redirect send people to `/login?next=<path>`; `useAuth` runs it through `safeNext` (utils), which only accepts paths on this site. Never navigate to a raw `next`
- `?next` param preserved through login → register cross-links so post-auth redirect lands correctly
- `bootstrapping` state = true while silent session restore is in flight; show a loading state, don't redirect

## Mobile-First Requirement

**Every UI change must work well on both mobile and desktop.** The desktop layout should never change as a side effect of mobile work, and mobile must never be an afterthought.

- Tailwind's breakpoint is `sm` = **640px** — use `sm:` to introduce desktop-only styles, not to hide mobile styles
- The app uses a **fixed bottom tab bar** (`sm:hidden fixed bottom-0`) for league navigation on mobile, replacing the desktop header nav links (`hidden sm:flex`). Add `pb-24 sm:pb-8` to page content inside a league to clear it
- The footer is hidden on mobile inside leagues (`hidden sm:block`) to avoid overlap with the tab bar
- **Tables**: `TABLE` on `<table>` and `TABLE_HEAD` on `<thead>`. They set the header (44px, 13px semibold, no wrapping) and the same side padding on header and body cells, at least 12px between labels. Give a `<th>` only its alignment (the same as its column) and width, and a `<td>` only `py-3.5`. A cell with `colSpan` needs `px-3 sm:px-5`. Don't remove the 1px shadows: they cover hairline gaps between cells on Android phones and zoomed pages.
- **Table columns**: hide low-priority columns on mobile with `hidden sm:table-cell` on both `<th>` and `<td>`
- **Dropdowns and popovers**: use `w-full sm:w-auto` so they don't overflow the viewport on small screens
- **Points / numeric values**: abbreviate with M/K notation to prevent overflow in tight grid cells
- **Test at 390×844** (iPhone 14 Pro size) — if it looks cramped or broken at that size, fix it before finishing

## UI/UX Standard

`Welcome.tsx` and `Dashboard.tsx` are the reference screens. Match them. Navigation, forms and settings are quiet. Game screens (leagues, dashboard, picks, standings, tournament, bracket) get their color from solid greens, big numbers, medals and golfer photos. Every game screen has at least one large colored surface showing the member's own status. A game screen that is only white, gray and dark green is not finished.

- **Two fonts**: Bitter (`font-display`) for titles, golfer names on a board, the League Caddie name and big numbers. Source Sans 3 (the default) for everything else, including names and points in table rows, buttons, nav, labels and chart text. See Fonts and Spacing below.
- **Hierarchy comes from size and weight**: page title `PAGE_TITLE`, section title `SECTION_TITLE`, supporting text `text-sm text-gray-600`. No eyebrow labels, no `uppercase`, no `tracking-[…]`. Title case only for a page's name wherever it is a title, link or browser tab (My Leagues, Playoff Bracket, League Rules, League Roster, Manage League). Sentence case for everything else: actions, questions, section headings, buttons, labels and sentences. A member's own number (rank, points, total) is the largest text on its card: at least `text-3xl` on cards, `text-[40px] sm:text-6xl` for the season total.
- **One title per page.** Don't repeat the league or page name above it.
- **Flat color**: no gradients, glows, blobs or colored shadows. `shadow-lg` only on things that float (menus, modals, toasts).
- **Boards**: `Board` says what this week or season means for the member. `TitleStrip` on top. Middle white: photo or trophy, one large line, then facts as big numbers with small labels. Bottom strip `green-700` (`green-900` once the season is over) with one white button and no other text; leave out `action` when there is nothing to do. Never show a fact twice: purse and points are only in the strip. It sizes itself with container queries (`@xl:`, `@4xl:`), so it fits narrow pages too. `scoreFacts()` in `leaderboard/scores.ts` makes a golfer's numbers.
- **Title strip**: `<TitleStrip {...tournamentTitle(t)} />` has the tournament's details only, nothing about the member. The dashboard covers their pick. Details wrap on small phones and must never be cut off, so keep them to three where you can.
- **Solid panels**: the season total card (`green-800`), league cards and the playoff champion (`STATUS` in `styles.ts`) stay solid green.
- **Stay in the scheme**: greens, white and neutral gray on app pages, with red only as text for a missed week, an error or a destructive action. Over-par scores are gray, not red. No yellow, amber, lime, blue, orange or pink, and no black or `green-950` backgrounds. The exceptions are the small rank medals, `Trophy` (gold, silver, bronze) and the light green of `ROW_MINE`, only for the member's own row and their golfers. Notices are a `stone-100` box with dark text.
- **Golfer photos** (`GolferAvatar`) are always in a circle, centered, never a cut-out on an edge. A large one is only for the pick in that tournament, with the golfer's name in the text. Best pick is an ordinary stat with no photo or color.
- **Course art** (`CourseArt`) belongs to the landing page only, not app pages or sign in. Don't replace it with another illustration.
- **No badges, chips or pills.** Live and multipliers are plain text from `tournamentNote`: "Live, 1.5× points".
- **Fewer boxes**: don't nest cards or wrap every stat in its own tile. Use a plain row, a divider or a table first. The Manage page is the exception: its settings, schedule and other rows sit in a gray `GROUP` box, so a long page of forms is easier to scan.
- **Icons only when they carry meaning** (status, close, menu). No icon badges beside headings, no emoji.
- **Empty states**: a short heading, one sentence, and the next action if there is one. Left aligned in a normal card, no large icon.
- **Copy**: say what it is or what to do, in plain words. No hype.
- **Contrast**: body text `text-gray-600` or darker on light, `text-green-100` or white on green. Never `text-gray-400` or `text-green-300` for text people need to read.
- **Motion**: color transitions on controls, and loading states. Nothing pulses for attention. Respect `prefers-reduced-motion`.
- **Keyboard and touch**: every control has a `focus-visible` outline and is at least 44px tall (`min-h-11`).

## Fonts

Set in `src/index.css`: the `@font-face` rules, the `@theme` fonts and text sizes, and a base rule that gives `h1`–`h3` Bitter.

- The files come from `@fontsource-variable/bitter` and `@fontsource-variable/source-sans-3` (free, open license) and are served from our own site. Never link Google Fonts. Only the upright latin and latin-ext files are used, so there is no real italic.
- `index.html` preloads the two latin files. If a package update renames them, change the paths there and in `index.css`.
- `h1`–`h3` get Bitter by themselves. Add `font-display` to anything else that needs it. Titles and numbers are `font-bold`; small headings (`text-base` and under) are `font-semibold`.
- Text sizes are larger than Tailwind's: `text-xs` 13px, `text-sm` 15.5px, `text-base` 17px (body), `text-lg` 19px, `text-xl` 21px. Change them in `@theme`, not per page. Titles use `leading-tight` (1.2), body text 1.5. Don't add `leading-relaxed` on app pages.

## Spacing

| Between | Space | Class |
|---|---|---|
| Top bar and the page | 20px, 32px from `sm` | `Layout`. Pages don't add their own top space |
| Page title (with its line of detail) and the first block | 24px | `space-y-6` on the page |
| Blocks and cards on a page | 24px | the same `space-y-6` |
| A block and a section whose title sits outside a card | 32px | `pt-2` on that section |
| Title and its line of detail | 4px or less | `space-y-1`, or nothing |
| Section title outside a card and its content | 12px | `space-y-3` |
| Section title in a card and its content | 16px | `space-y-4` on the card |
| Card padding | 20px, 24px from `sm` | `CARD` |
| Board padding | 20px, 32px at the sides once the board is 576px wide | `Board` |
| Lines in a board | 4px title to text, 20px and a thin line to the numbers | `Board` |
| A number and its label | 0–4px, always less than to the next number | `StatCard` |
| Table and list rows, above and below | 14px | `py-3.5` (`TABLE` sets the header's 44px) |

- The leaderboard and bracket have tighter rows (photos and a fixed height). `slotHeight` in `PlayoffBracket.tsx` depends on the row height, so change both together.
- A text link beside a section title uses `SECTION_LINK`, so its 44px height doesn't push the title down.
- A divided list that ends a card gets `[&>:last-child]:pb-0`, so the card's bottom space matches its top.
- Skeleton rows and boards in `Skeleton.tsx` copy the real heights. Update them when a row changes.

## Styling Conventions

- Radius: `rounded-xl` for cards, `rounded-lg` for buttons, inputs and rows, `rounded-full` only for avatars and medals
- Cards: `bg-white border border-gray-200 rounded-xl p-5 sm:p-6`, no shadow
- Color: `green-800` primary actions, `green-900` hover and boards, `ROW_MINE` (green-50 with a green-600 line on the left) your own row and your golfers on a leaderboard, `stone-100` notices and the chosen menu option, `green-700` ring for a selection, red for destructive or errors
- Primary button: `inline-flex items-center justify-center min-h-11 px-5 bg-green-800 hover:bg-green-900 disabled:opacity-40 text-white text-sm font-semibold rounded-lg transition-colors`
- Secondary button: same shape, `bg-white border border-gray-300 hover:border-gray-500 text-gray-800 font-medium`
- Destructive button: same shape, `border border-red-300 text-red-700 hover:bg-red-50`; solid `bg-red-700` only for the final confirm
- Focus: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800` (`outline-white` on green)
- Text input: `w-full min-h-11 border border-gray-400 rounded-lg px-3 text-base` plus the focus outline. `index.css` keeps every field at the body size (17px), because Safari zooms in on anything under 16px
- Overlay elements: rings on focused/selected items need a `p-1` buffer on the scroll container to avoid clipping
- Your own row has no visible "(you)": the highlight marks it, and "(you)" stays as `sr-only` text. First place is the same size as every other row
- Golf-style ranking: show `T2` for ties, no `#` prefix, first place as `1` (never `T1`)
- Use `tabular-nums` on numeric table columns for aligned digits
- `Welcome.tsx` shows example versions of app screens. It imports `PickBarChart` and `PlayoffBracketCard`, and copies the look of the standings table, the pick list (`GolferCard`) and the join requests panel. When you restyle any of those, update `Welcome.tsx` in the same change.

## Key Patterns

**Mutations always invalidate related queries:**
```ts
onSuccess: () => {
  queryClient.invalidateQueries({ queryKey: ["myLeagues"] });
}
```

**Nested `<a>` tags are invalid HTML** — if a whole card is a `<Link>`, use a `<button>` + `useNavigate()` for inner interactive elements, with `e.preventDefault()` to stop the outer link firing.

**Form inputs should not reset when React Query refetches** — initialize from loaded data with `useEffect` + a `initializedRef` boolean guard.

**Error messages from the backend** live at `err.response?.data?.detail`.

**`enabled: !!param`** on queries that depend on a route param to avoid fetching with `undefined`.
