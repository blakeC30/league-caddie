/**
 * LeagueRules — read-only rules and league configuration page.
 *
 * A short summary, this league's settings, then the full rules. Playoff rules
 * only show when playoffs are on. Every rule here describes what the backend
 * enforces (services/picks.py, scoring.py, playoff.py), so change them together.
 */

import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useLeague } from "../hooks/useLeague";
import { usePlayoffConfig } from "../hooks/usePlayoff";
import { SkeletonBlock } from "../components/Skeleton";
import { formatPoints } from "../utils";
import { PAGE_TITLE, SECTION_TITLE, TEXT_LINK } from "../styles";

// Within a match, members are ordered by seed, best first.
const DRAFT_ORDER: Record<string, { name: string; text: string }> = {
  snake: { name: "Snake", text: "The better seed goes first, and the order reverses for each new pick." },
  linear: { name: "Linear", text: "The better seed goes first for every pick." },
  top_seed_priority: { name: "Top seed priority", text: "The better seed gets all their picks before anyone else gets one." },
};

function Setting({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-3">
      <dt className="text-gray-600">{label}</dt>
      <dd className="font-semibold text-gray-900 text-right">{value}</dd>
    </div>
  );
}

function RuleSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2 sm:grid-cols-[12rem_1fr] sm:gap-6 border-t border-gray-200 py-6">
      <h2 className={SECTION_TITLE}>{title}</h2>
      <ul className="space-y-2.5 text-sm leading-relaxed text-gray-700 max-w-prose">{children}</ul>
    </section>
  );
}

export function LeagueRules() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const { data: league, isLoading: leagueLoading } = useLeague(leagueId!);
  const { data: playoffConfig, isLoading: playoffLoading } = usePlayoffConfig(leagueId!);

  useEffect(() => {
    document.title = "League rules — League Caddie";
  }, []);

  if (leagueLoading || playoffLoading) {
    return (
      <div className="space-y-6">
        <SkeletonBlock className="h-9 w-48" />
        <SkeletonBlock className="h-16" />
        <SkeletonBlock className="h-24" />
        <SkeletonBlock className="h-64" />
      </div>
    );
  }

  const playoffs = playoffConfig?.is_enabled && playoffConfig.playoff_size > 0 ? playoffConfig : null;
  const picksPerRound = playoffs?.picks_per_round ?? [];
  const samePicksEachRound = picksPerRound.every((n) => n === picksPerRound[0]);
  const matchSize = playoffs?.playoff_size === 32 ? 4 : 2; // round 1; later rounds are always 2
  const draftOrder = playoffs && DRAFT_ORDER[playoffs.draft_style];
  const penalty = league ? formatPoints(-Math.abs(league.no_pick_penalty), false) : "…";

  return (
    <div className="space-y-6">
      <div>
        <Link to={`/leagues/${leagueId}`} className={TEXT_LINK}>Back to dashboard</Link>
        <h1 className={PAGE_TITLE}>League rules</h1>
        <p className="mt-1 text-gray-600 break-words">{league?.name}</p>
      </div>

      <p className="max-w-prose text-lg leading-relaxed text-gray-900">
        Pick one golfer each week. You score the prize money they win. You can use each golfer once a season.{" "}
        {playoffs ? `The top ${playoffs.playoff_size} go into the playoffs.` : "Most points at the end wins."}
      </p>

      <dl className="text-sm border-t border-gray-200 sm:max-w-md divide-y divide-gray-200">
        <Setting label="No-pick penalty" value={penalty} />
        <Setting label="Playoffs" value={playoffs ? "On" : "Off"} />
        {playoffs && (
          <>
            <Setting label="Playoff draft order" value={draftOrder?.name ?? playoffs.draft_style} />
            <Setting
              label="Playoff picks per round"
              value={
                picksPerRound.length === 0 ? "—"
                : samePicksEachRound ? String(picksPerRound[0])
                : picksPerRound.map((n, i) => `Round ${i + 1}: ${n}`).join(", ")
              }
            />
          </>
        )}
      </dl>

      <div>
        <RuleSection title="Scoring">
          <li>
            Your points are your golfer's prize money times the tournament's multiplier. The league manager can set
            any tournament to 1.5× or 2× points.
          </li>
          <li>Points are added once the tournament is over and the prize money is official.</li>
          <li>
            Equal totals are ordered by most picks made, then best single week, then who joined the league first.
          </li>
        </RuleSection>

        <RuleSection title="Picks">
          <li>
            Picks for a tournament open once the previous PGA Tour event is over and its prize money is posted, even
            if that event isn't on your league's schedule.
          </li>
          <li>
            Once the field is announced, you can only pick golfers in it. Before that you can pick anyone, so check
            they end up playing.
          </li>
        </RuleSection>

        <RuleSection title="Deadlines">
          <li>
            Your pick locks when your golfer tees off in round 1. If there are no tee times yet, it locks when the
            tournament starts.
          </li>
          <li>If your golfer withdraws before teeing off, you can switch to anyone who hasn't started.</li>
          <li>You can still pick late, as long as your golfer hasn't teed off.</li>
          <li>
            After that, only the league manager can correct a pick, and only until{" "}
            {playoffs ? "the playoff bracket is set" : "the last tournament of the season is over"}.
          </li>
          <li>
            No pick by the last tee time scores {penalty}. Multipliers don't change it, and it shows once the prize
            money is official.
          </li>
          <li>Everyone else's picks are hidden until the whole field has teed off.</li>
        </RuleSection>

        <RuleSection title="Team events">
          <li>In two-person team events you still pick one golfer.</li>
          <li>You score the team's full prize money.</li>
          <li>Only the golfer you pick is used. You can pick their partner in another week, before or after.</li>
        </RuleSection>

        {playoffs && (
          <>
            <RuleSection title="Playoff format">
              <li>
                Seeds follow the final regular season standings. The bracket is set automatically once that prize money
                is official.
              </li>
              <li>
                The last tournaments on the schedule are the playoff rounds. Whoever scores most in each match goes
                through.
              </li>
              <li>
                {matchSize === 4
                  ? "Round 1 matches have four people. After that, every match is one against one."
                  : "Every match is one against one."}
              </li>
              <li>
                Points work as they do in the season, multipliers included. Ties go to the better seed, so seed 1 beats
                seed 4.
              </li>
            </RuleSection>

            <RuleSection title="Playoff picks">
              <li>
                Rank golfers in order before each round. When the tournament starts, League Caddie gives you your
                highest-ranked golfer who is playing and still available, in the league's draft order.
              </li>
              {draftOrder && <li>{draftOrder.name} order: {draftOrder.text}</li>}
              <li>
                Two people in the same match never get the same golfer, so you rank enough to cover every pick in the
                match{picksPerRound.length > 0 && `: ${picksPerRound[0] * matchSize} golfers in round 1`}.
              </li>
              <li>Golfers you used in the season are available again.</li>
            </RuleSection>

            <RuleSection title="Playoff deadlines">
              <li>Rankings open when the bracket is set, then again after each round is scored.</li>
              <li>
                Rankings lock at the first tee time of the tournament, not your golfer's. Everyone's playoff picks show
                after that.
              </li>
              <li>Each pick left empty scores {penalty}.</li>
            </RuleSection>

            <RuleSection title="If someone leaves">
              <li>
                During the regular season, the bracket shrinks if there are no longer enough members to fill it. It
                drops to the largest size that fits: 16, 8, 4 or 2. With fewer than 2 members there are no playoffs.
              </li>
              <li>
                After the regular season, the bracket stays the same size. Their place stays empty and can't win.
                Finished rounds don't change.
              </li>
            </RuleSection>
          </>
        )}
      </div>
    </div>
  );
}
