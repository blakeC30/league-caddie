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
├── styles.ts           # Shared class strings: BUTTON, INPUT, CARD, TABLE_HEAD, FOCUS… Use these before writing your own
├── store/
│   └── authStore.ts    # Zustand: { token, user, setAuth, setToken, clearAuth }
├── hooks/
│   ├── useAuth.ts      # Auth actions (login, register, logout, session bootstrap)
│   ├── useLeague.ts    # All league/membership/join/tournament-schedule hooks
│   ├── usePick.ts      # Tournaments, picks, standings hooks
│   └── usePlayoff.ts   # Playoff config, bracket, draft, pod, preferences hooks
├── pages/
│   ├── Welcome.tsx         # Public landing page — shown at / for unauthenticated visitors
│   ├── Login.tsx
│   ├── Register.tsx
│   ├── ForgotPassword.tsx  # Request password reset email (public)
│   ├── ResetPassword.tsx   # Set new password via reset token from URL (public)
│   ├── Leagues.tsx         # Post-login landing: league cards, start or join a league
│   ├── CreateLeague.tsx    # Start a league: name, plan, rules, schedule, then Stripe checkout
│   ├── Dashboard.tsx       # Per-league home — current tournament, pick status, standings
│   ├── MakePick.tsx        # Golfer selection form for upcoming tournament
│   ├── Picks.tsx            # Season total board + list of picks
│   ├── Standings.tsx        # Full standings table with tournament breakdown
│   ├── ManageLeague.tsx    # Manager panel — invite, settings, members, schedule, playoff config (auto-uses last N future tournaments as playoff rounds)
│   ├── LeagueRules.tsx     # Read-only rules + league config view (all members) — shows league settings + game rules; playoffs section shown only when enabled
│   ├── PlayoffBracket.tsx  # Bracket, champion board and match window (rankings are made in MakePick)
│   ├── TournamentDetail.tsx # Tournament leaderboard with per-round data, pick distribution chart
│   ├── JoinLeague.tsx      # Invite-link landing page (auth gate + confirm form)
│   ├── Roster.tsx          # League member roster — display name, first/last name, email, join date
│   ├── Settings.tsx        # User account settings — display name, first/last name, league membership
│   ├── Pricing.tsx         # Public pricing tiers — standalone page (no Layout), reads ?league_id=
│   ├── BillingSuccess.tsx  # Post-Stripe success page — standalone (no Layout), reads ?session_id & ?league_id
│   ├── BillingCanceled.tsx # Post-Stripe cancel page — standalone (no Layout), reads ?league_id
│   ├── PrivacyPolicy.tsx   # Public legal page — standalone (no Layout)
│   ├── TermsOfService.tsx  # Public legal page — standalone (no Layout)
│   └── PlatformAdmin.tsx   # Platform admin only — data sync trigger
├── components/
│   ├── Layout.tsx              # Auth-guarded shell — top nav, mobile bottom tab bar, auth gate
│   ├── AuthCard.tsx            # Green page frame for pages outside Layout (sign-in, join, billing, 404), plus AuthField and AuthError
│   ├── LeagueCard.tsx          # League card on Leagues page (rank, points, tournament info)
│   ├── PickForm.tsx            # Golfer selection (used by MakePick)
│   ├── GolferCard.tsx          # Selectable golfer row inside PickForm
│   ├── GolferAvatar.tsx        # Circular headshot from ESPN CDN with fallback initials
│   ├── StandingsTable.tsx      # Standings table (used by Dashboard + Leaderboard)
│   ├── TournamentBadge.tsx     # Status/multiplier/playoff badges + dates (compact mode for picks)
│   ├── CourseArt.tsx          # Landing page artwork (hole, prize money fairways) and all of its motion
│   ├── FlagIcon.tsx            # Golf flag SVG icon used in nav and empty states
│   ├── Skeleton.tsx            # Skeleton loading components for all major pages
│   ├── SortButton.tsx          # Sortable column header button (`onGreen` in table headers)
│   ├── StatCard.tsx            # One label and number, no box of its own (`onGreen` on a board)
│   ├── Spinner.tsx             # Fallback loading spinner (secondary pages)
│   ├── ErrorBoundary.tsx       # React error boundary wrapper
│   ├── Toaster.tsx             # Toast notification system
│   ├── Modal.tsx              # Window over the page, built on <dialog> (focus, Escape and backdrop close handled)
│   ├── PlayoffBracketCard.tsx  # Match card on the landing page; PlayoffBracket draws its own MatchCard
│   ├── PlanRequired.tsx       # Shown instead of a league page while the league has no paid plan
│   ├── PlayoffPreferenceEditor.tsx # Reusable ranked preference list editor (supports team events)
│   ├── picks/                  # Pick-related sub-components
│   │   ├── PicksTable.tsx      # Season pick history cards with sort/filter
│   │   ├── SeasonTotalCard.tsx  # Green board with the season total; put PicksStatCards inside it
│   │   ├── PicksStatCards.tsx   # Four figures in a row (picks made, missed cuts, best pick, average)
│   │   └── MemberDropdown.tsx   # Member selector for viewing other members' picks
│   ├── leaderboard/            # Leaderboard sub-components
│   │   ├── StandingsTr.tsx      # Standings table row
│   │   ├── PickBarChart.tsx     # Pick distribution bar chart
│   │   ├── TournamentPicksSection.tsx # Tournament picks breakdown
│   │   └── PlayoffRoundBreakdown.tsx  # Playoff round summary
│   └── manage/                 # ManageLeague sub-components
│       ├── LeagueSettingsSection.tsx
│       ├── MembersSection.tsx
│       ├── JoinRequestsSection.tsx
│       ├── InviteLinkSection.tsx
│       ├── TournamentScheduleSection.tsx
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
/*                              → redirect to /
```

**Welcome page auth pattern**: `Welcome.tsx` reads `useAuthStore` directly (not `useAuth`) to avoid triggering session bootstrap on a public page. If a token is in memory, it redirects immediately to `/leagues`.

## React Query Cache Keys

Always use these exact key shapes — mismatches cause stale data:

| Key | Hook |
|-----|------|
| `["leagueSummaries"]` | `useLeagueSummaries()` — batch summary for Leagues page; invalidated alongside `myLeagues` |
| `["myLeagues"]` | `useMyLeagues()` |
| `["league", leagueId]` | `useLeague(leagueId)` |
| `["leagueMembers", leagueId]` | `useLeagueMembers(leagueId)` |
| `["roster", leagueId]` | `useRoster(leagueId)` |
| `["leagueTournaments", leagueId]` | `useLeagueTournaments(leagueId)` |
| `["pendingRequests", leagueId]` | `usePendingRequests(leagueId)` |
| `["myRequests"]` | `useMyRequests()` |
| `["myPicks", leagueId]` | `useMyPicks(leagueId)` |
| `["allPicks", leagueId]` | `useAllPicks(leagueId)` |
| `["standings", leagueId]` | `useStandings(leagueId)` |
| `["tournaments", status\|"all"]` | `useTournaments(status?)` |
| `["tournamentField", tournamentId]` | `useTournamentField(tournamentId)` |
| `["joinPreview", inviteCode]` | `useJoinPreview(inviteCode)` |
| `["playoffConfig", leagueId]` | `usePlayoffConfig(leagueId)` |
| `["playoffBracket", leagueId]` | `useBracket(leagueId)` — auto-refetches every 60s while active |
| `["playoffPod", leagueId, podId]` | `usePodDetail(leagueId, podId)` |
| `["playoffDraftStatus", leagueId, podId]` | `usePodDraftStatus(leagueId, podId)` — polls every 30s while drafting |
| `["playoffPreferences", leagueId, podId]` | `useMyPreferences(leagueId, podId)` |
| `["tournamentLeaderboard", tournamentId]` | `useTournamentLeaderboard(tournamentId)` — invalidated by sync-status polling, no self-refetch |
| `["tournamentSyncStatus", tournamentId]` | `useTournamentSyncStatus(tournamentId)` — polls every 30s when in_progress; on `last_synced_at` change, invalidates `tournamentLeaderboard` |
| `["leaguePurchase", leagueId]` | `useLeaguePurchase(leagueId)` — season pass purchase status; invalidated on BillingSuccess |
| `["leagueEmails", leagueId]` | `useLeagueEmails(leagueId)` — manager-sent email history (last 20); invalidated on send |
| `["stripePricing"]` | `stripeApi.getPricing()` — public pricing tiers; fetched directly in Pricing page |

## API Conventions

- **Never import axios directly** — always use `src/api/client.ts`
- All API functions live in `src/api/endpoints.ts`, grouped by domain (`authApi`, `leaguesApi`, `picksApi`, `stripeApi`, etc.)
- `stripeApi.getPricing()` → `GET /stripe/pricing` (public — no auth)
- `stripeApi.createCheckoutSession(leagueId, tier, upgrade?)` → `POST /stripe/create-checkout-session` → `{url}` (manager auth); redirect to `url`
- `authApi.forgotPassword(email)` → `POST /auth/forgot-password` — always resolves 200; catch is for network errors only
- `authApi.resetPassword(token, new_password)` → `POST /auth/reset-password` — returns `TokenResponse`; 400 = invalid/expired token
- All functions return unwrapped data (not the Axios response object)
- TypeScript interfaces in `endpoints.ts` mirror backend Pydantic schemas
- On 401, the Axios interceptor silently refreshes via the httpOnly cookie, then retries. If refresh fails, it clears auth and redirects to `/login` (skips redirect from public pages to avoid loops)

### `LeagueTournamentOut` notable fields

| Field | Type | Notes |
|---|---|---|
| `effective_multiplier` | `number` | League-level override or global tournament multiplier (e.g. `2.0` for majors) |
| `all_r1_teed_off` | `boolean` | `true` when status is `in_progress` AND every Round 1 tee time has already passed. When `true` and the member has no pick, the pick window is permanently closed — hide the pick button entirely and show "Pick window closed" instead. |

### `GolferInField` — field endpoint type

`GET /tournaments/{id}/field` returns `GolferInField[]` (not plain `Golfer[]`). `GolferInField` extends `Golfer` with:

| Field | Type | Notes |
|---|---|---|
| `tee_time` | `string \| null` | ISO datetime string (UTC). `null` when tee times haven't been assigned yet. Used by `MakePick` to compute `teedOffGolferIds` when `tournament.status === "in_progress"`. |

**Teed-off filter pattern** (in `MakePick.tsx`): golfers with a `tee_time` in the past are added to `teedOffGolferIds` and passed to `PickForm` → `GolferCard`. They are hidden from the list. The existing pick is always exempt, so the member can still see their current selection.

## Auth Pattern

- `useAuth()` (from `src/hooks/useAuth.ts`) — the only hook components should call for auth
- `useAuthStore` (Zustand) — internal; don't call directly from pages/components
- `?next` param preserved through login → register cross-links so post-auth redirect lands correctly
- `bootstrapping` state = true while silent session restore is in flight; show a loading state, don't redirect

## Mobile-First Requirement

**Every UI change must work well on both mobile and desktop.** The desktop layout should never change as a side effect of mobile work, and mobile must never be an afterthought.

- Tailwind's breakpoint is `sm` = **640px** — use `sm:` to introduce desktop-only styles, not to hide mobile styles
- The app uses a **fixed bottom tab bar** (`sm:hidden fixed bottom-0`) for league navigation on mobile, replacing the desktop header nav links (`hidden sm:flex`). Add `pb-24 sm:pb-8` to page content inside a league to clear it
- The footer is hidden on mobile inside leagues (`hidden sm:block`) to avoid overlap with the tab bar
- **Table columns**: hide low-priority columns on mobile with `hidden sm:table-cell` on both `<th>` and `<td>`
- **Dropdowns and popovers**: use `w-full sm:w-auto` so they don't overflow the viewport on small screens
- **Points / numeric values**: abbreviate with M/K notation to prevent overflow in tight grid cells
- **Test at 390×844** (iPhone 14 Pro size) — if it looks cramped or broken at that size, fix it before finishing

## UI/UX Standard

`Welcome.tsx` and `Dashboard.tsx` are the reference screens. Match them. Chrome is flat and quiet; the color goes on content: the current tournament, your pick, the standings, the course art.

- **Hierarchy comes from size and weight**: page title `text-2xl sm:text-3xl font-semibold`, section title `text-lg font-semibold`, supporting text `text-sm text-gray-600`. No eyebrow labels, no `uppercase`, no `tracking-[…]`. Sentence case everywhere.
- **One title per page.** Don't repeat the league or page name above it.
- **Flat color**: no gradients, glows, blobs or colored shadows. `shadow-lg` only on things that float (menus, modals, toasts).
- **Green board** (`bg-green-900 rounded-xl text-white`): only for the main thing on a screen, one per screen. Table headers use the same flat `bg-green-900`.
- **Fewer boxes**: don't nest cards or wrap every stat in its own tile. Use a plain row, a divider or a table first.
- **Icons only when they carry meaning** (status, close, menu). No icon badges beside headings, no emoji.
- **Empty states**: a short heading, one sentence, and the next action if there is one. Left aligned in a normal card, no large icon.
- **Copy**: say what it is or what to do, in plain words. No hype.
- **Contrast**: body text `text-gray-600` or darker on light, `text-green-100` or white on green. Never `text-gray-400` or `text-green-300` for text people need to read.
- **Motion**: color transitions on controls, and loading states. Nothing pulses for attention. Respect `prefers-reduced-motion`.
- **Keyboard and touch**: every control has a `focus-visible` outline and is at least 44px tall (`min-h-11`).

## Styling Conventions

- Radius: `rounded-xl` for cards, `rounded-lg` for buttons, inputs and rows, `rounded-full` only for avatars and small counts
- Cards: `bg-white border border-gray-200 rounded-xl p-5 sm:p-6`, no shadow
- Color: `green-800` primary actions, `green-900` hover and boards, `green-50` your own row or a selection, `amber-300` on green for something that needs action, amber on light for warnings, red for destructive or errors
- Primary button: `inline-flex items-center justify-center min-h-11 px-5 bg-green-800 hover:bg-green-900 disabled:opacity-40 text-white text-sm font-semibold rounded-lg transition-colors`
- Secondary button: same shape, `bg-white border border-gray-300 hover:border-gray-500 text-gray-800 font-medium`
- Destructive button: same shape, `border border-red-300 text-red-700 hover:bg-red-50`; solid `bg-red-700` only for the final confirm
- Focus: `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-800` (`outline-white` on green)
- Text input: `w-full min-h-11 border border-gray-400 rounded-lg px-3 text-base sm:text-sm` plus the focus outline (16px on phones stops iOS zooming in)
- Overlay elements: rings on focused/selected items need a `p-1` buffer on the scroll container to avoid clipping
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
