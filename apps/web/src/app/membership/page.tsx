"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ActionButton } from "@/components/action-button";
import { AuthenticatedRoute } from "@/components/app/authenticated-route";
import { useSession } from "@/components/app/session-provider";
import { apiRequest, authHeaders, getUserErrorMessage } from "@/lib/api";
import { formatNaira } from "@/lib/money";
import type { StreetzUser } from "@/lib/types";

function Membership({ token, user }: { token: string; user: StreetzUser }) {
  const { updateSessionUser } = useSession();
  const [error, setError] = useState<string | null>(null);
  const paidThrough = user.subscriptionEndsAt ? new Date(user.subscriptionEndsAt) : null;
  const active = user.subscriptionStatus === "ACTIVE" && paidThrough && paidThrough > new Date();
  const offer = useQuery({
    queryKey: ["membership-offer"],
    queryFn: () => apiRequest<{ amountKobo: number; days: number }>("/payments/membership-offer"),
    enabled: !active,
  });

  async function join() {
    setError(null);
    try {
      const checkout = await apiRequest<{ alreadyActive?: boolean; subscriptionEndsAt?: string; authorizationUrl?: string; amountKobo?: number }>(
        "/payments/subscription/initialize", { method: "POST", headers: authHeaders(token) }
      );
      if (checkout.alreadyActive && checkout.subscriptionEndsAt) {
        updateSessionUser((current) => ({ ...current, subscriptionStatus: "ACTIVE", subscriptionEndsAt: checkout.subscriptionEndsAt }));
        return;
      }
      if (!checkout.authorizationUrl) throw new Error("Unable to open Paystack checkout.");
      if (checkout.amountKobo !== offer.data?.amountKobo) {
        await offer.refetch();
        throw new Error("Membership pricing has changed. Review the new price before continuing.");
      }
      window.location.assign(checkout.authorizationUrl);
    } catch (cause) {
      setError(getUserErrorMessage(cause));
    }
  }

  return (
    <section className="mx-auto max-w-xl px-5 py-8">
      <h1 className="text-2xl font-bold text-ink">Membership</h1>
      <div className="mt-5 rounded-3xl border border-line/10 bg-surface p-5">
        {active ? (
          <>
            <h2 className="text-lg font-semibold text-ink">Your membership is active</h2>
            <p className="mt-2 text-sm text-ink-600">Paid through {paidThrough.toLocaleDateString("en-NG", { dateStyle: "long" })}.</p>
            <p className="mt-2 text-sm text-ink-600">You can keep using Crushclub and your tickets after your membership ends.</p>
          </>
        ) : (
          <>
            <h2 className="text-lg font-semibold text-ink">Support Crushclub</h2>
            <p className="mt-2 text-sm text-ink-600">Membership is optional. All features are available with your free account. Event tickets are sold separately.</p>
            <ActionButton onClick={offer.data ? join : () => offer.refetch()} isLoading={offer.isLoading} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-action px-5 text-sm font-semibold text-action-foreground">
              {offer.data ? `Join for ${formatNaira(offer.data.amountKobo)} · ${offer.data.days} days` : offer.isLoading ? "Loading price…" : "Retry loading price"}
            </ActionButton>
          </>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      </div>
    </section>
  );
}

export default function MembershipPage() {
  return <AuthenticatedRoute activeTab="membership">{({ token, user }) => <Membership token={token} user={user} />}</AuthenticatedRoute>;
}
