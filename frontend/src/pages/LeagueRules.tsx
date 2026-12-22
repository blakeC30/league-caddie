/**
 * LeagueRules — read-only rules and league configuration page.
 *
 * A short summary, this league's settings, then the full rules. Playoff rules
 * only show when playoffs are on. Every rule here describes what the backend
 * enforces (services/picks.py, scoring.py, playoff.py), so change them together.
 */

import { useEffect } from "react";
import { isAxiosError } from "axios";
import { useParams } from "react-router-dom";
import { useLeague, useLeaguePurchase, useLeagueTournaments } from "../hooks/useLeague";
import { usePlayoffConfig } from "../hooks/usePlayoff";
import { BackLink } from "../components/BackLink";
import { LoadError } from "../components/LoadError";
import { PlanRequired } from "../components/PlanRequired";
import { SkeletonBlock } from "../components/Skeleton";
import { fmtTournamentName, formatPoints } from "../utils";
import { PAGE_TITLE, SECTION_TITLE } from "../styles";

// Within a match, members are ordered by seed, best first.
const DRAFT_ORDER: Record<string, { name: string; text: string }> = {
  snake: { name: "Snake", text: "the better seed goes first, and the order reverses for each new pick." },
  linear: { name: "Linear", text: "the better seed goes first for every pick." },
  top_seed_priority: { name: "Top seed priority", text: "the better seed gets all their picks before anyone else gets one." },
};

function Setting({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-green-100">{label}</dt>
      <dd className="font-display text-2xl font-bold tabular-nums">{children}</dd>
    </div>
  );
}

function RuleSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2 sm:grid-cols-[12rem_1fr] sm:gap-6 py-6">
      <h2 className={SECTION_TITLE}>{title}</h2>
      <ul className="space-y-2.5 text-sm text-gray-700 max-w-prose [&_strong]:text-gray-900">{children}</ul>
    </section>
  );
}

export function LeagueRules() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const league = useLeague(leagueId!);
  const { data: purchase, isLoading: purchaseLoading } = useLeaguePurchase(leagueId ?? "");
  const schedule = useLeagueTournaments(leagueId!);
  const playoffConfig = usePlayoffConfig(leagueId!);
  // 404 means the league never set up playoffs. Anything else is a failed request.
  const noPlayoffs = isAxiosError(playoffConfig.error) && playoffConfig.error.response?.status === 404;
  const failed = [league, schedule, ...(noPlayoffs ? [] : [playoffConfig])].filter((q) => q.isError);

  useEffect(() => {
    document.title = "League Rules — League Caddie";
  }, []);

  // Purchase gate — before errors, because the requests are refused without a plan
  if (!purchaseLoading && purchase !== undefined && !purchase?.paid_at) {
    return <PlanRequired leagueId={leagueId!} />;
  }

  const header = (
    <div>
      <BackLink to={`/leagues/${leagueId}`} />
      <h1 className={PAGE_TITLE}>League Rules</h1>
      {league.data && <p className="mt-1 text-gray-600 break-words">{league.data.name}</p>}
    </div>
  );

  if (failed.length > 0) {
    return (
      <div className="space-y-6">
        {header}
        <LoadError what="the league rules" onRetry={() => failed.forEach((q) => q.refetch())} />
      </div>
    );
  }

  if (!league.data || !schedule.data || playoffConfig.isLoading) {
    return (
      <div className="space-y-6">
        {header}
        <SkeletonBlock className="h-44" />
        <SkeletonBlock className="h-96" />
      </div>
    );
  }

  const config = noPlayoffs ? undefined : playoffConfig.data;
  const playoffs = config?.is_enabled && config.playoff_size > 0 ? config : null;
  const picksPerRound = playoffs?.picks_per_round ?? [];
  const matchSize = playoffs?.playoff_size === 32 ? 4 : 2; // round 1; later rounds are always 2
  const draftOrder = playoffs && DRAFT_ORDER[playoffs.draft_style];
  const penalty = formatPoints(league.data.no_pick_penalty, false);
  const extra = [2, 1.5]
    .map((multiplier) => ({
      multiplier,
      names: schedule.data
        .filter((t) => t.effective_multiplier === multiplier)
        .sort((a, b) => a.start_date.localeCompare(b.start_date))
        .map((t) => fmtTournamentName(t.name)),
    }))
    .filter((m) => m.names.length > 0);

  return (
    <div className="space-y-6">
      {header}

      <section aria-label="Summary" className="rounded-xl bg-green-800 p-5 sm:p-8 text-white">
        <p className="max-w-prose text-xl leading-normal">
          Pick one golfer each week. You score the prize money they win. You can use each golfer once a season.{" "}
          {playoffs ? `The top ${playoffs.playoff_size} go into the playoffs.` : "Most points at the end wins."}
        </p>
        <dl className="mt-6 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          <Setting label="No-pick penalty">{penalty}</Setting>
          <Setting label="Playoffs">{playoffs ? `Top ${playoffs.playoff_size}` : "Off"}</Setting>
          {playoffs && <Setting label="Playoff draft order">{draftOrder?.name ?? playoffs.draft_style}</Setting>}
          {picksPerRound.length > 0 && (
            <Setting label="Playoff picks">
              {picksPerRound.map((n, i) => (
                <span key={i} className="block font-sans text-base tracking-normal">Round {i + 1}, {n} {n === 1 ? "golfer" : "golfers"}</span>
              ))}
            </Setting>
          )}
        </dl>
      </section>

      <div className="bg-white border border-gray-200 rounded-xl px-5 sm:px-6 divide-y divide-gray-200">
        <RuleSection title="Extra points">
          {extra.map((m) => (
            <li key={m.multiplier}><strong>{m.multiplier}× points:</strong> {m.names.join(", ")}</li>
          ))}
          {extra.length === 0 && <li>No tournament on this league's schedule is worth extra points.</li>}
        </RuleSection>

        <RuleSection title="Scoring">
          <li>
            Your points are your golfer's <strong>prize money times the tournament's multiplier</strong>. The league manager can set
            any tournament to 1.5× or 2× points.
          </li>
          <li>Points are added once the tournament is over and the prize money is <strong>official</strong>.</li>
          <li>
            Members with <strong>equal totals</strong> share the same place. They are listed, and seeded for the playoffs, by most
            picks made, then best single week, then who joined the league first.
          </li>
        </RuleSection>

        <RuleSection title="Picks">
          <li>
            Picks for a tournament <strong>open once the previous PGA Tour event is over</strong> and its prize money is posted, even
            if that event isn't on your league's schedule.
          </li>
          <li>
            Once the field is announced, you can <strong>only pick golfers in it</strong>. Before that you can pick anyone, so check
            they end up playing.
          </li>
        </RuleSection>

        <RuleSection title="Deadlines">
          <li>
            Your pick <strong>locks when your golfer tees off</strong> in round 1. If there are no tee times yet, it locks when the
            tournament starts.
          </li>
          <li>If your golfer <strong>withdraws before teeing off</strong>, you can switch to anyone who hasn't started.</li>
          <li>You can still <strong>pick late</strong>, as long as your golfer hasn't teed off.</li>
          <li>
            After that, <strong>only the league manager</strong> can correct a pick, and only until{" "}
            {playoffs ? "the playoff bracket is set" : "the last tournament of the season is over"}.
          </li>
          <li>
            <strong>No pick</strong> by the last tee time scores <strong>{penalty}</strong>. Multipliers don't change it, and it shows once the prize
            money is official.
          </li>
          <li>Everyone else's picks are <strong>hidden</strong> until the whole field has teed off.</li>
        </RuleSection>

        <RuleSection title="Team events">
          <li>In two-person team events you still pick <strong>one golfer</strong>.</li>
          <li>You score the <strong>team's full prize money</strong>.</li>
          <li><strong>Only the golfer you pick is used.</strong> You can pick their partner in another week, before or after.</li>
        </RuleSection>

        {playoffs && (
          <>
            <RuleSection title="Playoff format">
              <li>
                <strong>Seeds</strong> follow the final regular season standings. The bracket is set automatically once that prize money
                is official.
              </li>
              <li>
                The <strong>last tournaments on the schedule</strong> are the playoff rounds. Whoever scores most in each match goes
                through.
              </li>
              <li>
                {matchSize === 4
                  ? "Round 1 matches have four people. After that, every match is one against one."
                  : "Every match is one against one."}
              </li>
              <li>
                Points work as they do in the season, multipliers included. <strong>Ties go to the better seed</strong>, so seed 1 beats
                seed 4.
              </li>
            </RuleSection>

            <RuleSection title="Playoff picks">
              <li>
                <strong>Rank golfers</strong> in order before each round. When the tournament starts, League Caddie gives you your
                highest-ranked golfer who is playing and still available, in the league's draft order.
              </li>
              {draftOrder && <li><strong>{draftOrder.name} order:</strong> {draftOrder.text}</li>}
              <li>
                Two people in the same match <strong>never get the same golfer</strong>, so you rank enough to cover every pick in the
                match{picksPerRound.length > 0 && `: ${picksPerRound[0] * matchSize} golfers in round 1`}.
              </li>
              <li>Golfers you used in the season are <strong>available again</strong>.</li>
            </RuleSection>

            <RuleSection title="Playoff deadlines">
              <li>Rankings <strong>open when the bracket is set</strong>, then again after each round is scored.</li>
              <li>
                Rankings <strong>lock at the first tee time of the tournament</strong>, not your golfer's. Everyone's playoff picks show
                after that.
              </li>
              <li>Each pick left empty scores <strong>{penalty}</strong>.</li>
            </RuleSection>

            <RuleSection title="If someone leaves">
              <li>
                <strong>During the regular season</strong>, the bracket shrinks if there are no longer enough members to fill it. It
                drops to the largest size that fits: 16, 8, 4 or 2. With fewer than 2 members there are no playoffs.
              </li>
              <li>
                <strong>After the regular season</strong>, the bracket stays the same size. Their place stays empty and can't win.
                Finished rounds don't change.
              </li>
            </RuleSection>
          </>
        )}
      </div>
    </div>
  );
}
