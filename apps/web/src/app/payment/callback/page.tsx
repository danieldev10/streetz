"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoadingState } from "@/components/loading-state";
import { BrandLogo } from "@/components/brand-logo";
import { useSession } from "@/components/app/session-provider";
import { apiRequest, authHeaders, getUserErrorMessage } from "@/lib/api";
import { trackPurchase, type AnalyticsPurchase } from "@/lib/marketing";
import { clearPendingEventCheckout } from "@/lib/pending-event-checkout";

function PaymentCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { token, status, refreshSession, updateSessionUser } = useSession();
  const [message, setMessage] = useState("Verifying your payment...");
  const [restartEventPath, setRestartEventPath] = useState<string | null>(null);
  const hasStartedVerification = useRef(false);

  useEffect(() => {
    if (hasStartedVerification.current) {
      return;
    }
    if (status === "checking") return;

    const reference = searchParams.get("reference") ?? searchParams.get("trxref");
    const purpose = searchParams.get("purpose");
    const eventId = searchParams.get("eventId");
    const savedToken = token;
    const isCombinedEventTicketPayment = purpose === "membership-event-ticket";
    const isEventTicketPayment = purpose === "event-ticket" || isCombinedEventTicketPayment;
    const eventRedirectPath = eventId ? `/events/${encodeURIComponent(eventId)}` : "/events";

    if (!reference) {
      window.setTimeout(() => setMessage("Payment reference was not returned. Please try again."), 0);
      return;
    }

    if (!savedToken) {
      window.setTimeout(() => setMessage("Please log in again so crushclub can verify this payment."), 0);
      return;
    }

    hasStartedVerification.current = true;

    apiRequest<{
      status: string;
      analyticsPurchase?: AnalyticsPurchase;
      refundRequired?: boolean;
      message?: string;
      subscriptionStatus?: "INACTIVE" | "ACTIVE" | "PAST_DUE" | "CANCELLED";
      subscriptionEndsAt?: string | null;
    }>(isCombinedEventTicketPayment ? "/payments/events/checkout/verify" : isEventTicketPayment ? "/payments/events/ticket/verify" : "/payments/subscription/verify", {
      method: "POST",
      headers: authHeaders(savedToken),
      body: JSON.stringify({ reference }),
    })
      .then(async (response) => {
        if (response.status !== "SUCCESS") {
          if (isCombinedEventTicketPayment && ["ABANDONED", "FAILED"].includes(response.status)) {
            clearPendingEventCheckout();
            setRestartEventPath(eventRedirectPath);
            setMessage("This payment was not completed. Start a new checkout to pay only the ticket price.");
            return;
          }
          setMessage(response.status === "PENDING" ? "Your payment is still processing. Please check again shortly." : "Your payment was not completed. Please try again.");
          return;
        }
        if (response.subscriptionStatus) {
          updateSessionUser((current) => ({
            ...current,
            subscriptionStatus: response.subscriptionStatus ?? current.subscriptionStatus,
            subscriptionEndsAt: response.subscriptionEndsAt ?? current.subscriptionEndsAt,
          }));
          await refreshSession({ force: true });
        }

        if (isEventTicketPayment) {
          clearPendingEventCheckout();
        }

        if (isEventTicketPayment && response.refundRequired) {
          setMessage(response.message ?? "Payment received, but this event is no longer available. Refunds are being processed and we will contact you by email.");
          window.setTimeout(() => router.replace(eventRedirectPath), 2400);
          return;
        }

        if (isEventTicketPayment && !response.refundRequired) trackPurchase(response.analyticsPurchase);

        setMessage(isEventTicketPayment ? "Ticket confirmed. Taking you into crushclub..." : "Payment verified. Taking you into crushclub...");
        window.setTimeout(() => router.replace(isEventTicketPayment ? eventRedirectPath : "/membership"), 900);
      })
      .catch((error) => {
        setMessage(getUserErrorMessage(error));
      });
  }, [refreshSession, router, searchParams, status, token, updateSessionUser]);

  return (
    <main className="grid min-h-screen place-items-center bg-surface px-4 text-ink">
      <section className="w-full max-w-sm rounded-lg border border-border-soft bg-surface p-6 text-center">
        <BrandLogo size="payment" className="mx-auto" priority />
        <p className="mt-3 text-sm font-bold text-ink-500">{message}</p>
        {restartEventPath && <Link className="mt-4 inline-block font-semibold text-brand-strong" href={restartEventPath}>Return to tickets</Link>}
        {status === "unauthenticated" && <Link className="mt-4 inline-block font-semibold text-brand-strong" href={`/?mode=login&next=${encodeURIComponent("/payment/callback?" + searchParams.toString())}`}>Log in</Link>}
      </section>
    </main>
  );
}

export default function PaymentCallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-surface px-4 text-ink">
          <LoadingState label="Loading payment status" />
        </main>
      }
    >
      <PaymentCallbackContent />
    </Suspense>
  );
}
