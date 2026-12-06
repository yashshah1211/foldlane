import type { LedgerSnapshot } from "./ledger";
import { spendingDay } from "./spending";

export const CASHBACK_OFFER = {
  id:"cafe-week-one", merchant:"lake-cafe", ratePercent:1, min:10_000, cap:1_000,
  start:"2026-12-05", end:"2026-12-11",
} as const;

export function cashbackAmount(amount: number) {
  return amount < CASHBACK_OFFER.min ? 0 : Math.min(CASHBACK_OFFER.cap,Math.floor(amount / 100));
}

export function cashbackEligibility(snapshot: LedgerSnapshot, merchant: string, at = snapshot.scenarioDay) {
  if (merchant !== CASHBACK_OFFER.merchant) return "ineligible";
  const day = at.includes("T") ? spendingDay(at) : at;
  if (snapshot.awards.some(award=>award.id === CASHBACK_OFFER.id)) return "already-earned";
  if (day < CASHBACK_OFFER.start || day > CASHBACK_OFFER.end) return "expired";
  return "available";
}
