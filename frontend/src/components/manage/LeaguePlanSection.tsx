import { useState } from "react";
import type { LeaguePurchaseEvent, LeaguePurchaseStatus, PricingTier } from "../../api/endpoints";
import { stripeApi } from "../../api/endpoints";
import { TIER_ORDER } from "./constants";
import { BUTTON, CARD, FOCUS, GROUP, SECTION_LINK, SECTION_TITLE, TABLE, TABLE_HEAD } from "../../styles";
import type { ConfirmModalState } from "./shared";

const tierName = (tier: string) => tier.charAt(0).toUpperCase() + tier.slice(1);
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export interface LeaguePlanSectionProps {
  leagueId: string;
  purchase: LeaguePurchaseStatus | null | undefined;
  purchaseFailed: boolean;
  /** undefined while prices load */
  pricingTiers: PricingTier[] | undefined;
  pricingFailed: boolean;
  purchaseEvents: LeaguePurchaseEvent[];
  /** There is nothing left to upgrade. The next season has its own plan. */
  seasonOver: boolean;
  onConfirm: (modal: ConfirmModalState) => void;
}

export function LeaguePlanSection({
  leagueId,
  purchase,
  purchaseFailed,
  pricingTiers,
  pricingFailed,
  purchaseEvents,
  seasonOver,
  onConfirm,
}: LeaguePlanSectionProps) {
  const [billingLoading, setBillingLoading] = useState(false);
  const [upgradeSelectedTier, setUpgradeSelectedTier] = useState<string>("");
  const [billingEditing, setBillingEditing] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");

  async function handleQuickPurchase(tier: string, upgrade = false) {
    if (!leagueId) return;
    setCheckoutError("");
    setBillingLoading(true);
    try {
      const { url } = await stripeApi.createCheckoutSession(leagueId, tier, upgrade ? "upgrade" : undefined);
      window.location.href = url;
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setCheckoutError(msg ?? "The payment page didn't open. Try again.");
      setBillingLoading(false);
    }
  }

  const starter = pricingTiers?.find((t) => t.tier === "starter");
  const currentPrice = pricingTiers?.find((t) => t.tier === purchase?.tier)?.amount_cents;
  const upgrades = (pricingTiers ?? []).filter(
    (t) => (TIER_ORDER[t.tier] ?? 0) > (TIER_ORDER[purchase?.tier ?? ""] ?? 0)
  );
  const upgradeCost = (t: PricingTier) => Math.max(0, t.amount_cents - (currentPrice ?? 0));
  const selected = upgrades.find((t) => t.tier === upgradeSelectedTier);

  const pricesMissing = (
    <p role="status" className="text-sm text-gray-600">
      {pricingFailed ? "The prices didn't load. Refresh the page to try again." : "Loading prices…"}
    </p>
  );

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="flex items-center justify-between gap-4">
        <h2 className={SECTION_TITLE}>{purchase ? `League plan, ${purchase.season_year} season` : "League plan"}</h2>
        {purchase?.paid_at && !seasonOver && purchase.tier !== "elite" && (
          <button
            type="button"
            onClick={() => { setBillingEditing(!billingEditing); setUpgradeSelectedTier(""); }}
            className={SECTION_LINK}
          >
            {billingEditing ? "Done" : "Upgrade"}
          </button>
        )}
      </div>

      {purchase === undefined ? (
        <p role="status" className="text-sm text-gray-600">
          {purchaseFailed ? "Your plan didn't load. Refresh the page to try again." : "Loading your plan…"}
        </p>
      ) : !purchase?.paid_at ? (
        <>
          <p className="text-sm px-4 py-3 rounded-lg bg-stone-100 text-gray-900">
            <strong>This league has no plan for this season.</strong> Picks and standings open once it does.
          </p>
          {starter ? (
            <button type="button" onClick={() => handleQuickPurchase("starter")} disabled={billingLoading} className={BUTTON}>
              {billingLoading ? "Opening payment page…" : `Buy Starter plan, ${dollars(starter.amount_cents)}`}
            </button>
          ) : pricesMissing}
        </>
      ) : (
        <>
          <dl className={GROUP}>
            {[
              ["Plan", purchase.tier ? tierName(purchase.tier) : "—"],
              ["Member limit", purchase.member_limit?.toLocaleString() ?? "—"],
              ["Price", currentPrice != null ? `${dollars(currentPrice)} a season` : "—"],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between sm:justify-start gap-4 px-4 py-3.5">
                <dt className="shrink-0 text-gray-600 sm:w-52">{label}</dt>
                <dd className="font-medium text-gray-900 tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          {/* Upgrade — not offered on elite, the top plan */}
          {billingEditing && purchase.tier !== "elite" && (
            <div className="pt-4 border-t border-gray-200 space-y-4">
              <h3 className="text-base font-semibold text-gray-900">Upgrade your plan</h3>
              {currentPrice == null ? pricesMissing : (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {upgrades.map((t) => (
                      <button
                        key={t.tier}
                        type="button"
                        aria-pressed={t === selected}
                        onClick={() => setUpgradeSelectedTier(t.tier)}
                        className={`flex flex-col items-start p-4 text-left text-sm text-gray-600 bg-white rounded-lg border transition-colors ${FOCUS} ${
                          t === selected ? "border-transparent ring-2 ring-green-700" : "border-gray-300 hover:border-gray-500"
                        }`}
                      >
                        <span className="block font-semibold text-gray-900">{tierName(t.tier)}</span>
                        <span className="block font-display text-lg font-bold leading-tight text-gray-900 tabular-nums">{dollars(upgradeCost(t))} to upgrade</span>
                        <span className="block mt-1">Up to {t.member_limit.toLocaleString()} members, as low as {dollars(t.amount_cents / t.member_limit)} each</span>
                        <span className="block">Full price {dollars(t.amount_cents)} a season</span>
                      </button>
                    ))}
                  </div>
                  {selected && (
                    <p className="text-sm text-gray-600">
                      You pay {dollars(upgradeCost(selected))}, the difference from your current plan. It goes on your own
                      card, not the card of whoever bought the plan.
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={!selected || billingLoading}
                    onClick={() => {
                      if (!selected) return;
                      onConfirm({
                        title: `Upgrade to ${tierName(selected.tier)}?`,
                        message: `You pay ${dollars(upgradeCost(selected))} on the next page, with your own card. The league can then have up to ${selected.member_limit.toLocaleString()} members.`,
                        confirmLabel: "Continue to payment",
                        onConfirm: () => handleQuickPurchase(selected.tier, true),
                      });
                    }}
                    className={BUTTON}
                  >
                    {billingLoading ? "Opening payment page…" : selected ? `Upgrade to ${tierName(selected.tier)}` : "Upgrade"}
                  </button>
                </>
              )}
            </div>
          )}

          {purchaseEvents.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-base font-semibold text-gray-900">Payments</h3>
              <div className="border border-gray-200 rounded-lg overflow-x-auto">
                <table className={TABLE}>
                  <thead className={TABLE_HEAD}>
                    <tr>
                      <th className="text-left">Type</th>
                      <th className="text-left">Plan</th>
                      <th className="text-left">Date</th>
                      <th className="text-right">Amount</th>
                      <th className="text-left">Paid by</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200 text-gray-600">
                    {purchaseEvents.map((event) => (
                      <tr key={event.id}>
                        <td className="py-3.5 font-medium text-gray-900">{event.event_type === "upgrade" ? "Upgrade" : event.event_type === "duplicate" ? "Paid twice, refund due" : "Purchase"}</td>
                        <td className="py-3.5">{tierName(event.tier)}</td>
                        <td className="py-3.5 whitespace-nowrap">
                          {new Date(event.paid_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                        </td>
                        <td className="py-3.5 text-right font-medium text-gray-900 tabular-nums">{dollars(event.amount_cents)}</td>
                        <td className="py-3.5 whitespace-nowrap">{event.paid_by_email ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
      {checkoutError && <p role="alert" className="text-sm text-red-700">{checkoutError}</p>}
    </section>
  );
}
