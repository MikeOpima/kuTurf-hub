import type { RefundReason } from "./payments/core";
import type { Pitch } from "./admin/turfs";
import type { RateTier } from "./admin/timetable";

export const METHOD_LABELS: Record<string, string> = { MTN_MOMO: "MTN MoMo", AIRTEL_MONEY: "Airtel Money", CARD: "Card", CASH: "Cash" };
export const REFUND_LABELS: Record<RefundReason, string> = {
  CANCELLED: "Booking cancelled",
  SLOT_TAKEN: "Paid too late, slot already taken",
  OVERPAID: "Paid more than the price",
  WRONG_AMOUNT: "Wrong amount received",
};
export const SIZE_LABELS: Record<Pitch["size"], string> = {
  "5_A_SIDE": "5-a-side",
  "7_A_SIDE": "7-a-side",
  "11_A_SIDE": "11-a-side",
};
export const TIER_LABELS: Record<RateTier, string> = {
  OFF_PEAK: "Off-peak",
  STANDARD: "Standard",
  PEAK_FLOODLIGHT: "Evening floodlight",
  WEEKEND: "Weekend",
};
