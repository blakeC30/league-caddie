/**
 * Welcome — public landing page.
 *
 * Shown to unauthenticated visitors at /. Authenticated users are immediately
 * redirected to /leagues.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuthStore } from "../store/authStore";
import { useStripePricing } from "../hooks/useLeague";
import { CourseArt, PrizeGreen, PrizeLane, PrizeRough } from "../components/CourseArt";
import { FlagIcon } from "../components/FlagIcon";
import { PlayoffBracketCard } from "../components/PlayoffBracketCard";
import { PickBarChart } from "../components/leaderboard/PickBarChart";
import { authApi, usersApi, type GolferPickGroup, type PlayoffPodOut } from "../api/endpoints";
import { formatPoints, rankClass } from "../utils";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-900";
const FOCUS_ON_GREEN = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const BUTTON = `inline-flex items-center justify-center min-h-12 px-6 bg-green-800 hover:bg-green-900 text-white font-semibold rounded-lg transition-colors ${FOCUS}`;
const BUTTON_ON_GREEN = `inline-flex items-center justify-center min-h-12 px-6 bg-white hover:bg-lime-100 text-green-900 font-semibold rounded-lg transition-colors ${FOCUS_ON_GREEN}`;
const FOOTER_LINK = `inline-flex items-center min-h-11 sm:min-h-0 hover:text-white transition-colors rounded-lg ${FOCUS_ON_GREEN}`;
const HEADING = "text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight leading-tight text-balance";

// ── Example data. Members are made up; tournament facts are real (March 2026). ──

const EXAMPLE = {
  league: "Golf Buddies League",
  members: 12,
  last: { event: "The Players Championship", topPrize: 4500000 },
  pick: "Xander Schauffele",
  noPick: ["Owen"],
  joinRequests: ["Chris", "Amy"],
};

// Screen-reader descriptions of the still pictures below.
const DESCRIPTIONS = {
  hero: "Example league, Golf Buddies League. Standings after The Players Championship: Dave is first with $8,480,400 after picking Cameron Young, who won $4,500,000. Sam is second with $6,145,750 after picking Xander Schauffele, who won $1,725,000. Mike is third with $5,839,850 after picking Tommy Fleetwood, who won $731,250. Ellie is fourth with $5,683,600 after picking Scottie Scheffler, who won $271,250.",
  picks: "Bar chart of the league’s 12 picks: Scheffler 4, Fleetwood 2, Åberg 1, Lowry 1, McIlroy 1, Schauffele 1 (Sam’s pick), Young 1 and one member with no pick.",
  pickList: "Example pick list: Jordan Spieth and Xander Schauffele are marked used, Tony Finau is selected, and Patrick Cantlay and Viktor Hovland are available.",
  joinRequests: "Example join requests panel: Chris and Amy are waiting, each with Approve and Deny.",
  bracket: "Example bracket: Ellie beat Dave and Sam beat Mike in round one, so Sam plays Ellie in round two, where the draft is open.",
};

const STANDINGS = [
  { name: "Dave", golfer: "Cameron Young", week: 4500000, total: 8480400 },
  { name: "Sam", golfer: "Xander Schauffele", week: 1725000, total: 6145750 },
  { name: "Mike", golfer: "Tommy Fleetwood", week: 731250, total: 5839850 },
  { name: "Ellie", golfer: "Scottie Scheffler", week: 271250, total: 5683600 },
];

const PRIZES = [
  { golfer: "Cameron Young", finish: "1st", pickedBy: "Dave", money: 4500000, move: "Dave, 6th to 1st" },
  { golfer: "Xander Schauffele", finish: "3rd", pickedBy: "Sam", money: 1725000, move: "Sam, 4th to 2nd" },
  { golfer: "Tommy Fleetwood", finish: "T8", pickedBy: "Mike, Beth", money: 731250, move: "Mike, 2nd to 3rd" },
  { golfer: "Scottie Scheffler", finish: "T22", pickedBy: "Ellie, Kelsey, Priya, Tom", money: 271250, move: "Ellie, 1st to 4th" },
  { golfer: "Shane Lowry", finish: "missed cut", pickedBy: "Jen", money: 0, move: "Jen, 9th to 11th" },
];

const PICKS: GolferPickGroup[] = [
  ["Scottie Scheffler", 4], ["Tommy Fleetwood", 2], ["Ludvig Åberg", 1], ["Shane Lowry", 1], ["Rory McIlroy", 1],
  ["Xander Schauffele", 1], ["Cameron Young", 1],
].map(([name, count]) => ({
  golfer_id: String(name),
  golfer_name: String(name),
  pick_count: Number(count),
  pickers: [],
  earnings_usd: null,
  missed_cut: false,
}));

const PICK_LIST = [
  { golfer: "Jordan Spieth", used: true },
  { golfer: "Patrick Cantlay" },
  { golfer: "Tony Finau", selected: true },
  { golfer: "Viktor Hovland" },
  { golfer: "Xander Schauffele", used: true },
];

function pod(id: number, position: number, winner: string | null, members: [seed: number, name: string, points: number | null][]): PlayoffPodOut {
  return {
    id,
    bracket_position: position,
    status: winner ? "completed" : "drafting",
    winner_user_id: winner,
    members: members.map(([seed, name, points]) => ({
      id: seed,
      user_id: name,
      display_name: name,
      seed,
      draft_position: seed,
      total_points: points,
      is_eliminated: winner !== null && winner !== name,
    })),
    picks: [],
    active_draft_slot: null,
    is_picks_visible: true,
  };
}

const SEMIFINALS = [
  pod(1, 1, "Ellie", [[1, "Dave", 1180000], [4, "Ellie", 1342500]]),
  pod(2, 2, "Sam", [[2, "Sam", 1067000], [3, "Mike", 905000]]),
];
const FINAL = pod(3, 1, null, [[2, "Sam", null], [4, "Ellie", null]]);

const STEPS = [
  { title: "Make your pick", text: "Choose anyone in that week’s tournament. You can change your mind until your pro tees off on Thursday. If you haven’t picked by Wednesday, we email you a reminder." },
  { title: "Follow the tournament", text: "Watch your pro on the live leaderboard. Everyone’s picks are revealed once the whole field has started." },
  { title: "Add the prize money", text: "Official winnings go onto your total, usually a day or two after the tournament ends. Miss the cut and you usually score nothing. Forget to pick and you lose points: 50,000, unless your organizer changes it." },
];

const ORGANIZER = [
  { title: "Picks come in without you", text: "Everyone picks on their own phone, and used pros are blocked. If someone texts you a pick anyway, you can enter it for them during the regular season." },
  { title: "Scores add themselves up", text: "Prize money, multipliers, missed weeks and standings are worked out for you." },
  { title: "You set the schedule", text: "Choose which PGA Tour events count. You can start partway through the season." },
  { title: "You decide who’s in", text: "Share one invite link. Approve people yourself, or let everyone in automatically." },
];

const QUESTIONS = [
  { q: "I’ve been sent an invite link. What do I do?", a: "Open it, sign in or create a free account, and ask to join." },
  { q: "Can we start partway through the season?", a: "Yes. Only the tournaments on your schedule count." },
  { q: "Does League Caddie handle our prize pot?", a: "No. The only payment is the organizer’s league plan." },
  { q: "Can I be in more than one league?", a: "Up to five on one account, counting any you’re waiting to join." },
];

// ── Pieces of the app, shown as still pictures ──

/** Static app screen: `inert` hides it from focus and screen readers, which get `description` instead. */
function Screen({ description, caption, captionClass = "text-gray-600", children }: {
  description: string;
  caption: ReactNode;
  captionClass?: string;
  children: ReactNode;
}) {
  return (
    <figure>
      <p className="sr-only">{description}</p>
      <div inert>{children}</div>
      <figcaption className={`mt-3 text-sm ${captionClass}`}>{caption}</figcaption>
    </figure>
  );
}

function Initials({ name, className }: { name: string; className: string }) {
  return (
    <span className={`flex items-center justify-center shrink-0 rounded-full bg-green-800 text-white font-semibold ${className}`}>
      {name.split(" ").map((part) => part[0]).join("")}
    </span>
  );
}

function Check({ className }: { className: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
    </svg>
  );
}

/** Short amounts on phones, full from sm up, like the app's standings. */
function Points({ value, prefix = "" }: { value: number; prefix?: string }) {
  return (
    <>
      <span className="sm:hidden">{prefix}{formatPoints(value)}</span>
      <span className="hidden sm:inline">{prefix}{formatPoints(value, false)}</span>
    </>
  );
}

/** The whole game in one table: friend, pick, what it won, season total. */
function ExampleLeague() {
  const cell = "px-1.5 first:pl-2 last:pr-2 sm:px-2 sm:first:pl-3 sm:last:pr-3";
  return (
    <div className="bg-gray-50 rounded-xl p-3 sm:p-5 text-gray-900">
      <p className="text-2xl font-semibold">{EXAMPLE.league}</p>
      <p className="mt-1 text-gray-600">Standings after {EXAMPLE.last.event}</p>
      <div className="mt-4 overflow-hidden rounded-xl border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-green-900 text-white whitespace-nowrap">
            <tr>
              <th className={`${cell} py-2.5 text-left font-medium`}>Pos</th>
              <th className={`${cell} py-2.5 text-left font-medium`}>Player and pick</th>
              <th className={`${cell} py-2.5 text-right font-medium`}>This week</th>
              <th className={`${cell} py-2.5 text-right font-medium`}>Total</th>
            </tr>
          </thead>
          <tbody>
            {STANDINGS.map(({ name, golfer, week, total }, i) => (
              <tr key={name} className={`border-t border-gray-100 whitespace-nowrap ${i % 2 ? "bg-gray-50" : ""}`}>
                <td className={`${cell} py-3 tabular-nums ${rankClass(i + 1)}`}>{i + 1}</td>
                <td className={`${cell} py-3`}>
                  <p className="text-base font-semibold leading-tight">{name}</p>
                  <p className="mt-0.5 text-xs sm:text-[13px] text-gray-600"><span className="max-sm:hidden">picked </span>{golfer}</p>
                </td>
                <td className={`${cell} py-3 text-right tabular-nums font-bold text-green-700`}><Points value={week} prefix="+" /></td>
                <td className={`${cell} py-3 text-right tabular-nums font-medium`}><Points value={total} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="border-t border-gray-100 py-3 text-center text-sm font-medium text-green-800">View all {EXAMPLE.members} members</p>
      </div>
    </div>
  );
}

/** Prize money as distance: every ball is exactly money / top prize of the way to the pin. */
function PrizeHole() {
  const list = useRef<HTMLUListElement>(null);

  // Plays each lane once as it scrolls in (CSS in CourseArt). Lanes rest at their final length until the
  // observer reports one off screen, so a failure here never leaves a lane empty.
  useEffect(() => {
    if (!list.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      let playing = 0;
      for (const { target, isIntersecting } of entries) {
        const lane = target as HTMLElement;
        if (!isIntersecting) {
          lane.dataset.lane = "wait";
          continue;
        }
        if (lane.dataset.lane === "wait") {
          lane.style.setProperty("--delay", `${playing++ * 90}ms`);
          lane.dataset.lane = "run";
        }
        observer.unobserve(lane);
      }
    }, { rootMargin: "0px 0px -15% 0px" });
    for (const lane of list.current.children) observer.observe(lane);
    return () => observer.disconnect();
  }, []);

  return (
    <figure>
      <div className="relative overflow-hidden bg-green-800 text-white max-sm:-mx-4 sm:rounded-xl pl-4 pr-9 sm:pl-10 sm:pr-24 lg:pr-[190px] pt-10 pb-8 sm:pt-12 sm:pb-10">
        <PrizeGreen className="absolute z-10 -top-[15%] h-[130%] w-[300px] -right-[220px] sm:top-4 sm:h-[calc(100%-2rem)] sm:w-[190px] sm:right-px lg:w-[220px] lg:right-20" />
        <PrizeRough className="absolute inset-y-0 right-0 h-full w-[80px] max-lg:hidden" />
        <ul ref={list} className="space-y-5 sm:space-y-6">
          {PRIZES.map(({ golfer, finish, pickedBy, money, move }, i) => (
            <li key={golfer}>
              {/* Two lines above the lane, one on wide screens; stops short of the green */}
              <div className="mb-2 pr-[52px] sm:pr-24 lg:pr-32 xl:grid xl:grid-cols-[14.5rem_7.5rem_1fr_auto] items-baseline gap-x-3">
                <div className="flex justify-between gap-2 text-base max-[380px]:text-sm sm:text-lg font-semibold whitespace-nowrap xl:contents">
                  <p>{golfer}, {finish}</p>
                  <p className="tabular-nums text-amber-300">${money.toLocaleString("en-US")}</p>
                </div>
                <div className="flex flex-wrap justify-between gap-x-3 text-sm sm:text-base text-green-100 whitespace-nowrap xl:contents">
                  <p>Picked by {pickedBy}</p>
                  <p>{move}</p>
                </div>
              </div>
              <PrizeLane percent={(money / EXAMPLE.last.topPrize) * 100} shift={i * 70} />
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="mt-3 text-sm text-gray-600">
        Distance shows prize money, not shots. Places are league standings before and after. This example counts The Players at 1×.
      </figcaption>
    </figure>
  );
}

/** Mirrors the PickForm list and GolferCard states. */
function ExamplePickList() {
  return (
    <div className="bg-white rounded-xl border border-amber-500 p-4 sm:p-6 space-y-2">
      {PICK_LIST.map(({ golfer, used, selected }) => (
        <div
          key={golfer}
          className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${
            used
              ? "border-gray-200 bg-gray-50"
              : selected
              ? "border-green-600 bg-green-50 ring-2 ring-green-500"
              : "border-gray-200 bg-white"
          }`}
        >
          <Initials name={golfer} className={`w-10 h-10 text-sm ${used ? "opacity-40" : ""}`} />
          <p className={`flex-1 font-medium ${used ? "text-gray-500" : "text-gray-900"}`}>{golfer}</p>
          {used && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-200 text-gray-600">Used</span>}
          {selected && (
            <span className="w-5 h-5 rounded-full bg-green-700 text-white flex items-center justify-center">
              <Check className="w-3 h-3" />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Mirrors the Manage League join requests panel. */
function ExampleJoinRequests() {
  return (
    <div className="bg-white rounded-2xl border border-amber-300 p-5 sm:p-6 space-y-4">
      <p className="text-base font-semibold text-gray-900">
        Join Requests
        <span className="ml-2 text-xs font-semibold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">{EXAMPLE.joinRequests.length}</span>
      </p>
      <div className="bg-gray-50 rounded-xl border border-gray-100 divide-y divide-gray-100">
        {EXAMPLE.joinRequests.map((name) => (
          <div key={name} className="flex items-center gap-3 px-4 py-3">
            <p className="flex-1 text-sm font-semibold text-gray-900">{name}</p>
            <span className="text-xs font-semibold text-green-800 bg-green-100 px-3 py-1.5 rounded-lg">Approve</span>
            <span className="text-xs font-medium text-red-700">Deny</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Welcome() {
  const token = useAuthStore((s) => s.token);
  const setAuth = useAuthStore((s) => s.setAuth);
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const { data: pricingTiers = [] } = useStripePricing();
  // Only attempt silent restore in standalone mode (home screen install).
  // Desktop users get restored by useAuth() in Layout when they navigate to
  // an authenticated page — no need to delay the Welcome page for them.
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in window.navigator && (navigator as { standalone?: boolean }).standalone === true);
  const [restoring, setRestoring] = useState(!token && isStandalone);

  useEffect(() => {
    document.title = "League Caddie";
  }, []);

  // Attempt a silent session restore so returning users (e.g. home screen
  // app after force-close) go straight to /leagues instead of seeing Welcome.
  useEffect(() => {
    if (token || !isStandalone) {
      setRestoring(false);
      return;
    }
    authApi
      .refresh()
      .then(({ access_token }) => {
        // Set the token BEFORE calling me() so the request interceptor
        // attaches it as a Bearer header. Without this, me() gets a 401
        // and the refresh interceptor fires again unnecessarily.
        useAuthStore.getState().setToken(access_token);
        return usersApi.me().then((u) => setAuth(u, access_token));
      })
      .catch(() => {
        // Refresh failed OR me() failed — clear any partial state so the
        // app stays cleanly logged out and shows the Welcome page.
        clearAuth();
      })
      .finally(() => setRestoring(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (token) return <Navigate to="/leagues" replace />;

  // Branded loading state while the refresh attempt is in flight.
  if (restoring) {
    return (
      <div className="min-h-screen bg-green-900" />
    );
  }

  return (
    <main className="min-h-screen bg-white text-gray-900 antialiased overflow-x-hidden">
      {/* ── Header ── */}
      <header className="px-4 sm:px-6 bg-green-900 text-white">
        <div className="max-w-6xl mx-auto h-16 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight whitespace-nowrap">
            <FlagIcon className="w-5 h-5 flex-shrink-0" />
            League Caddie
          </span>
          <nav className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
            <Link
              to="/login"
              className={`inline-flex items-center min-h-11 px-3 text-sm font-medium text-green-100 hover:text-white rounded-lg transition-colors whitespace-nowrap ${FOCUS_ON_GREEN}`}
            >
              Sign in
            </Link>
            <Link
              to="/register"
              className={`inline-flex items-center min-h-11 px-3 sm:px-4 text-sm font-semibold text-green-900 bg-white hover:bg-lime-100 rounded-lg transition-colors whitespace-nowrap ${FOCUS_ON_GREEN}`}
            >
              Start a league
            </Link>
          </nav>
        </div>
      </header>

      {/* ── Hero ── */}
      <section className="relative overflow-hidden bg-green-900 text-white px-4 sm:px-6 pb-16 lg:pb-20">
        {/* Mirrored below xl so the fairway leaves to the right, clear of the headline; phones crop to the flag */}
        <div className="absolute inset-x-0 top-0 h-36 overflow-hidden md:h-full">
          <CourseArt
            full
            className="absolute top-0 -right-[189px] w-[384px] -scale-x-100 md:top-6 md:-right-[300px] md:w-[640px] xl:top-0 xl:right-auto xl:left-1/2 xl:scale-x-100"
          />
        </div>
        <div className="relative max-w-6xl mx-auto grid gap-10 md:gap-14 xl:grid-cols-[minmax(0,1fr)_620px] xl:gap-6">
          <div className="pt-[136px] md:pt-16 xl:pt-0 xl:self-center">
            <h1 className="text-4xl md:text-[2.5rem] xl:text-[3.5rem] font-semibold leading-[1.06] tracking-tight max-xl:text-balance md:max-xl:max-w-[31rem]">
              Run a fantasy golf league with your friends
            </h1>
            <p className="mt-5 text-lg text-green-100 leading-relaxed max-w-md md:max-xl:max-w-[26rem]">
              You and your friends each pick one PGA Tour pro a week. The prize money your pro wins is added to your score.
              League Caddie collects the picks, does the scoring and keeps the standings.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link to="/register" className={BUTTON_ON_GREEN}>
                Start a league
              </Link>
              <a
                href="#pricing"
                className={`inline-flex items-center justify-center min-h-12 px-4 font-medium text-white underline-offset-4 hover:underline rounded-lg ${FOCUS_ON_GREEN}`}
              >
                See pricing
              </a>
            </div>
            <p className="mt-4 text-green-100">One price per league. Friends join free with your invite link.</p>
          </div>

          <div className="md:max-w-[480px] xl:py-24">
            <Screen
              description={DESCRIPTIONS.hero}
              caption="Example league with made-up members. Tournament results are real, from March 2026."
              captionClass="text-green-100 xl:max-w-[320px]"
            >
              <ExampleLeague />
            </Screen>
          </div>
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="py-16 sm:py-24 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto grid gap-12 lg:grid-cols-2 lg:gap-16 items-center">
          <div>
            <h2 className={HEADING}>Pick one pro a week and score what they win</h2>
            <div className="mt-8 space-y-6">
              {STEPS.map(({ title, text }) => (
                <div key={title}>
                  <h3 className="text-2xl font-semibold tracking-tight text-green-800">{title}</h3>
                  <p className="mt-1 text-lg text-gray-700 leading-relaxed max-w-prose">{text}</p>
                </div>
              ))}
            </div>
          </div>
          <Screen description={DESCRIPTIONS.picks} caption="The Players Championship, example league.">
            {/* Larger, darker labels, and no minimum width so all bars fit on a phone */}
            <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 [&_span]:!text-[11px] sm:[&_span]:!text-xs [&_.text-gray-500]:text-gray-700 [&_.text-red-400]:text-red-700 [&_.overflow-x-auto>div]:!min-w-0 [&_.overflow-x-auto>div]:pr-3 sm:[&_.overflow-x-auto>div]:pr-0 [&_.overflow-x-auto>div>div:last-child]:!h-14">
              <p className="text-base font-semibold text-gray-900 mb-4">Who everyone picked</p>
              <PickBarChart groups={PICKS} noPickMembers={EXAMPLE.noPick} isCompleted={false} myGolferName={EXAMPLE.pick} totalMembers={EXAMPLE.members} />
            </div>
          </Screen>
        </div>
      </section>

      {/* ── The big week ── */}
      <section className="pb-16 sm:pb-24 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">
          <div className="grid gap-5 lg:grid-cols-2 lg:gap-16 items-end">
            <h2 className={HEADING}>One great pick can put you in first</h2>
            <div className="space-y-3 text-lg text-gray-700 leading-relaxed">
              <p>
                Cameron Young won The Players Championship in March and earned $4,500,000. In our example league only
                Dave had picked him, and Dave went from sixth to first.
              </p>
              <p>Four people picked Scottie Scheffler, who tied for 22nd and earned $271,250.</p>
            </div>
          </div>
          <div className="mt-10">
            <PrizeHole />
          </div>
        </div>
      </section>

      {/* ── Once ── */}
      <section className="py-16 sm:py-28 px-4 sm:px-6 bg-amber-300 text-green-950">
        <div className="max-w-6xl mx-auto grid gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16 items-center">
          <div>
            <h2 className="text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight leading-[1.05] text-balance">
              You can only pick each pro once a season
            </h2>
            <div className="mt-6 space-y-4 text-lg leading-relaxed max-w-xl">
              <p>
                Use the world No.&nbsp;1 in February and you can’t pick him for the majors. Knowing when to use the best
                players is half the game.
              </p>
              <p>
                Your organizer can also make big tournaments count for more. Majors are set to double points to start
                with, and The Players to 1.5×. Both can be changed.
              </p>
            </div>
          </div>
          <Screen
            description={DESCRIPTIONS.pickList}
            caption="Part of Sam’s list for the next tournament. Used pros are back next season. Example league."
            captionClass="text-green-950"
          >
            <ExamplePickList />
          </Screen>
        </div>
      </section>

      {/* ── For the organizer ── */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 bg-amber-100">
        <div className="max-w-6xl mx-auto">
          <h2 className={HEADING}>Run your league without the spreadsheet</h2>
          <p className="mt-4 text-lg text-gray-800">You choose the rules. League Caddie does the tracking.</p>
          <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-16 items-start">
            <div>
              <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
                {ORGANIZER.map(({ title, text }) => (
                  <div key={title}>
                    <dt className="text-lg font-semibold">{title}</dt>
                    <dd className="mt-1 text-gray-800 leading-relaxed">{text}</dd>
                  </div>
                ))}
              </dl>
              <Link to="/register" className={`mt-10 ${BUTTON}`}>
                Start a league
              </Link>
            </div>
            <Screen
              description={DESCRIPTIONS.joinRequests}
              caption="Example league."
              captionClass="text-gray-800"
            >
              <ExampleJoinRequests />
            </Screen>
          </div>
        </div>
      </section>

      {/* ── Playoffs ── */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 bg-green-950 text-white">
        <div className="max-w-6xl mx-auto grid gap-12 lg:grid-cols-2 lg:gap-16 items-center">
          <div>
            <h2 className={`${HEADING} text-amber-300`}>Finish the season with a playoff</h2>
            <div className="mt-6 space-y-4 text-lg text-green-100 leading-relaxed max-w-xl">
              <p>
                Playoffs are optional. Turn them on and the last tournaments on your schedule become a bracket. The top
                of the standings qualify, and whoever earns the most points in each match goes through.
              </p>
              <p>
                Everyone ranks the pros they want and League Caddie assigns them, so two people in the same match never
                get the same pro. Pros you used earlier in the season are available again.
              </p>
              <p>No playoff? The highest total at the end of the season wins.</p>
            </div>
          </div>
          <Screen
            description={DESCRIPTIONS.bracket}
            caption="Example league and made-up scores."
            captionClass="text-green-100"
          >
            {/* The card's own light grays and pulsing dot are toned for a still picture */}
            <div className="grid gap-4 sm:grid-cols-2 sm:items-center [&_.text-gray-400]:text-gray-600 [&_.opacity-50]:opacity-75 [&_.animate-pulse]:animate-none">
              <div className="space-y-4">
                {SEMIFINALS.map((p) => (
                  <PlayoffBracketCard key={p.id} pod={p} leagueId="" currentUserId="" roundNumber={1} picksPerPlayer={2} />
                ))}
              </div>
              <PlayoffBracketCard pod={FINAL} leagueId="" currentUserId="" roundNumber={2} picksPerPlayer={2} />
            </div>
          </Screen>
        </div>
      </section>

      {/* ── Pricing ── */}
      <section id="pricing" className="py-16 sm:py-24 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto grid gap-8 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-16">
          <div>
            <h2 className={HEADING}>One price per league. Friends play free.</h2>
            <p className="mt-5 text-lg text-gray-700 leading-relaxed max-w-lg">
              The organizer pays once per season. Every plan has every feature, so choose by the size of your group.
              You can move up later if more people join.
            </p>
          </div>
          <div className="lg:row-span-2">
            {pricingTiers.length > 0 ? (
              <ul>
                {pricingTiers.map((t) => (
                  <li key={t.tier} className="flex items-center justify-between gap-4 py-5 border-b first:border-t border-gray-300">
                    <div>
                      <p className="text-xl font-semibold">{t.tier.charAt(0).toUpperCase() + t.tier.slice(1)}</p>
                      <p className="mt-1 text-gray-700">Up to {t.member_limit.toLocaleString()} members</p>
                    </div>
                    <div className="text-right">
                      <p className="text-3xl font-semibold tabular-nums text-green-800">${(t.amount_cents / 100).toFixed(2)}</p>
                      <p className="text-sm text-gray-600">per league, per season</p>
                      <p className="text-sm text-gray-600">
                        as low as ${(t.amount_cents / t.member_limit / 100).toFixed(2)} each
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-5 border-y border-gray-300 text-lg">Prices are shown when you create your league.</p>
            )}
          </div>
          <div className="lg:col-start-1 lg:row-start-2">
            <Link to="/register" className={BUTTON}>
              Start a league
            </Link>
            <p className="mt-4 text-sm text-gray-600">
              Creating an account is free. You pay when you create the league. Tax may be added at checkout.
            </p>
          </div>
        </div>
      </section>

      {/* ── Questions ── */}
      <section className="py-16 sm:py-24 px-4 sm:px-6 bg-gray-50 border-t border-gray-200">
        <div className="max-w-6xl mx-auto">
          <h2 className={HEADING}>Common questions</h2>
          <dl className="mt-10 grid gap-x-16 gap-y-8 md:grid-cols-2">
            {QUESTIONS.map(({ q, a }) => (
              <div key={q}>
                <dt className="text-lg font-semibold">{q}</dt>
                <dd className="mt-1 text-gray-700 leading-relaxed">{a}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ── Close ── */}
      <section className="relative overflow-hidden bg-green-700 text-white px-4 sm:px-6 pt-16 pb-72 lg:py-32">
        <div className="absolute inset-x-0 bottom-0 h-64 overflow-hidden lg:h-full">
          <CourseArt className="absolute top-0 left-1/2 -ml-[135px] w-[576px] -scale-x-100 lg:ml-10 lg:w-[1088px]" />
        </div>
        <div className="relative max-w-6xl mx-auto">
          <h2 className={`${HEADING} max-w-xl`}>
            Start your fantasy golf league
          </h2>
          <p className="mt-5 text-xl max-w-md">Choose your tournaments, invite your friends and make your first picks.</p>
          <Link to="/register" className={`mt-8 ${BUTTON_ON_GREEN}`}>
            Start a league
          </Link>
          <p className="mt-3">
            Already have an account?{" "}
            <Link
              to="/login"
              className={`inline-flex items-center min-h-11 font-medium underline underline-offset-4 rounded-lg ${FOCUS_ON_GREEN}`}
            >
              Sign in
            </Link>
          </p>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="py-8 px-4 sm:px-6 bg-green-950">
        <div className="max-w-6xl mx-auto space-y-3">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-green-200">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <FlagIcon className="w-4 h-4 flex-shrink-0" />
              League Caddie
            </span>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <Link to="/register" className={FOOTER_LINK}>
                Create account
              </Link>
              <Link to="/login" className={FOOTER_LINK}>
                Sign in
              </Link>
              <Link to="/terms" className={FOOTER_LINK}>
                Terms of Service
              </Link>
              <Link to="/privacy" className={FOOTER_LINK}>
                Privacy Policy
              </Link>
              <a href="mailto:support@league-caddie.com" className={FOOTER_LINK}>
                Contact Us
              </a>
            </div>
          </div>
          <p className="text-center sm:text-left text-sm text-green-200">
            League Caddie is an independent product. It is not affiliated with or endorsed by the PGA TOUR, any
            tournament or any player.
          </p>
          <p className="text-center text-xs text-green-200">
            © {new Date().getFullYear()} League Caddie LLC
          </p>
        </div>
      </footer>
    </main>
  );
}
