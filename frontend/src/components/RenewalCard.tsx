/**
 * RenewalCard — starts the league's next season, on the dashboard and the Manage page.
 *
 * Shows nothing until the season's results are final. Keeping the current plan is one button, then a confirmation.
 * Members see that it's up to their manager.
 */

import { useState } from "react";
import { stripeApi } from "../api/endpoints";
import { useIsManager, useRenewal, useRenewFree, useStripePricing } from "../hooks/useLeague";
import { BUTTON, BUTTON_SECONDARY, CARD, SECTION_TITLE, TEXT_LINK } from "../styles";
import { Modal } from "./Modal";
import { PlanPicker } from "./PlanPicker";

const errorText = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? fallback;

export function RenewalCard({ leagueId }: { leagueId: string }) {
  const isManager = useIsManager(leagueId);
  const { data: renewal } = useRenewal(leagueId);
  const { data: tiers, isError: pricesFailed } = useStripePricing();
  const renewFree = useRenewFree(leagueId);
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");

  if (!renewal?.season_over || isManager === undefined) return null;
  const year = renewal.next_season_year;

  if (!isManager) {
    return year ? (
      <section className={`${CARD} space-y-1`}>
        <h2 className={SECTION_TITLE}>The {year} season</h2>
        <p className="text-sm text-gray-600">It begins once your league manager starts it. You’re already in.</p>
      </section>
    ) : null;
  }

  if (!year) {
    return (
      <section className={`${CARD} space-y-1`}>
        <h2 className={SECTION_TITLE}>Next season</h2>
        <p className="text-sm text-gray-600">
          The {renewal.season_year + 1} schedule isn’t out yet. You can start the next season here once it is.
        </p>
      </section>
    );
  }

  const fits = tiers?.filter((t) => t.member_limit >= renewal.member_count) ?? [];
  // A league that never had a plan has to choose one.
  const mustChoose = !renewal.tier;
  const plan = fits.find((t) => t.tier === (chosen || renewal.tier)) ?? fits[0];

  async function pay(tier: string) {
    setError("");
    setPaying(true);
    try {
      const { url } = await stripeApi.createCheckoutSession(leagueId, tier, "renew");
      window.location.href = url;
    } catch (err) {
      setError(errorText(err, "The payment page didn’t open. Try again."));
      setPaying(false);
    }
  }

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="space-y-1">
        <h2 id="renewal-title" className={SECTION_TITLE}>Start the {year} season</h2>
        <p className="text-sm text-gray-600">
          Members, settings and playoffs carry over. Points go back to zero and every golfer can be picked again.
        </p>
      </div>

      {renewal.is_free ? (
        <button type="button" onClick={() => setConfirming(true)} disabled={renewFree.isPending} className={BUTTON}>
          {renewFree.isPending ? "Starting…" : `Start ${year} season`}
        </button>
      ) : !plan ? (
        <p role="status" className="text-sm text-gray-600">
          {pricesFailed ? "The prices didn’t load. Refresh the page to try again." : "Loading prices…"}
        </p>
      ) : (
        <>
          {(choosing || mustChoose) && (
            <div className="space-y-1">
              <PlanPicker tiers={tiers!} selected={plan.tier} onSelect={setChosen} labelledBy="renewal-title" members={renewal.member_count} />
              {fits.length < tiers!.length && (
                <a href={`/leagues/${leagueId}/manage#members`} className={TEXT_LINK}>Remove members</a>
              )}
            </div>
          )}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button type="button" onClick={() => setConfirming(true)} disabled={paying} className={BUTTON}>
                {paying ? "Opening payment page…" : `Start ${year} season, $${(plan.amount_cents / 100).toFixed(2)}`}
              </button>
              {!choosing && !mustChoose && (
                <button type="button" onClick={() => setChoosing(true)} className={TEXT_LINK}>Choose a different plan</button>
              )}
            </div>
            <p className="text-sm text-gray-600">
              <span className="capitalize">{plan.tier}</span> plan, up to {plan.member_limit.toLocaleString()} members. You have{" "}
              {renewal.member_count.toLocaleString()}. Tax may be added at checkout.
            </p>
          </div>
        </>
      )}
      {confirming && (
        <Modal title={`Start the ${year} season?`} onClose={() => setConfirming(false)}>
          <p className="text-sm text-gray-600">
            {renewal.is_free
              ? `Your league moves to ${year} right away. `
              : `You pay $${((plan?.amount_cents ?? 0) / 100).toFixed(2)} plus any tax on the next page. Your league moves to ${year} once the payment goes through. `}
            You can’t undo it. The {renewal.season_year} results stay under Past seasons on the Standings page.
          </p>
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={() => setConfirming(false)} className={BUTTON_SECONDARY}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                if (renewal.is_free) renewFree.mutate();
                else if (plan) void pay(plan.tier);
              }}
              className={BUTTON}
            >
              {renewal.is_free ? "Start season" : "Continue to payment"}
            </button>
          </div>
        </Modal>
      )}
      {(error || renewFree.isError) && (
        <p role="alert" className="text-sm text-red-700">{error || errorText(renewFree.error, "The season wasn’t started. Try again.")}</p>
      )}
    </section>
  );
}
