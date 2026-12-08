import { apiRequest, authHeaders } from "@/lib/api";
import { trackCheckout } from "@/lib/marketing";
import type { StreetzEvent, StreetzEventTicketType } from "@/lib/types";
import { getEventCheckoutQuote } from "./event-display";

export async function openPaidTicketCheckout(token: string, event: StreetzEvent, tier: StreetzEventTicketType, quantity: number) {
  const quote = getEventCheckoutQuote(tier.priceKobo, quantity, event.serviceChargePercent);
  const checkout = await apiRequest<{ authorizationUrl?: string; totalAmountKobo: number }>(
    `/payments/events/${event.id}/ticket/initialize`,
    {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({
        ticketTypeId: tier.id, quantity,
        expectedTotalKobo: event.serviceChargePercent === undefined ? undefined : quote.totalAmountKobo,
      }),
    },
  );
  if (!checkout.authorizationUrl) throw new Error("Paystack did not return a checkout URL.");
  if (checkout.totalAmountKobo !== quote.totalAmountKobo) {
    throw new Error("Ticket pricing has changed. Refresh the event to see the new total.");
  }
  trackCheckout(event.id, checkout.totalAmountKobo, quantity);
  window.location.assign(checkout.authorizationUrl);
}
