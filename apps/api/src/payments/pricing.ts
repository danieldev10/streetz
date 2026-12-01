import { BadRequestException } from "@nestjs/common";

export const MEMBERSHIP_OFFER = { amountKobo: 350_000, days: 30 } as const;
export const EVENT_SERVICE_CHARGE_PERCENT = 4;

export function getEventCheckoutAmounts(unitPriceKobo: number, quantity: number) {
  const ticketAmountKobo = unitPriceKobo * quantity;
  const serviceChargeKobo = Math.round(ticketAmountKobo * EVENT_SERVICE_CHARGE_PERCENT / 100);
  const totalAmountKobo = ticketAmountKobo + serviceChargeKobo;
  // Payment.amountKobo is a PostgreSQL integer.
  if (totalAmountKobo > 2_147_483_647) {
    throw new BadRequestException("This order exceeds the maximum checkout amount.");
  }
  return { ticketAmountKobo, serviceChargeKobo, totalAmountKobo };
}
