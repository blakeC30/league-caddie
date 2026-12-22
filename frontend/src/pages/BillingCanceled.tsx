/**
 * BillingCanceled — shown when the user cancels out of Stripe checkout.
 *
 * Route: /billing/canceled (public, outside Layout wrapper)
 *
 * Reads ?league_id from the URL. It is missing when the checkout was for a new league.
 * No charge was made — just let the user try again.
 */

import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AuthCard } from "../components/AuthCard";
import { BUTTON } from "../styles";

export function BillingCanceled() {
  const [searchParams] = useSearchParams();
  const leagueId = searchParams.get("league_id");

  useEffect(() => {
    document.title = "Checkout canceled — League Caddie";
  }, []);

  return (
    <AuthCard title="Checkout canceled">
      <p className="text-sm text-gray-600">
        {leagueId
          ? "You haven't been charged and your league hasn't changed."
          : "You haven't been charged and the league wasn't created. You can start it again from My leagues."}
      </p>
      <Link to={leagueId ? `/leagues/${leagueId}` : "/leagues"} className={`${BUTTON} w-full`}>
        {leagueId ? "Back to league" : "Back to my leagues"}
      </Link>
    </AuthCard>
  );
}
