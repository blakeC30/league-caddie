/**
 * PlanRequired — shown instead of a league page while the league has no paid plan.
 */

import { Link } from "react-router-dom";
import { useIsManager } from "../hooks/useLeague";
import { BUTTON, CARD, PAGE_TITLE } from "../styles";

export function PlanRequired({ leagueId }: { leagueId: string }) {
  const isManager = useIsManager(leagueId);

  return (
    <div className={`${CARD} space-y-5`}>
      <div className="space-y-2">
        <h1 className={PAGE_TITLE}>This league needs a plan</h1>
        <p className="text-sm text-gray-600">
          {isManager
            ? "Picks and standings open once the league has a plan for this season."
            : "Picks and standings open once your league manager buys a plan for this season."}
        </p>
      </div>
      {isManager && (
        <Link to={`/leagues/${leagueId}/manage`} className={BUTTON}>
          Go to league plan
        </Link>
      )}
    </div>
  );
}
