import { isLuxeSlug, luxeLocationNote, type LuxeLocationMode } from "./luxe-booking-locations";

export const LUXE_TRAVEL_FEE_CENTS = 5000;

export function luxeTravelFeeCents(mode: LuxeLocationMode): number {
  return mode === "travel" ? LUXE_TRAVEL_FEE_CENTS : 0;
}

export function prepareBookingPrice(input: {
  slug: string;
  servicePriceCents: number;
  currency: string;
  addOnTotalCents: number;
  notes: string;
  location?: { mode: LuxeLocationMode; address: string };
}) {
  // Reserved price lines are generated here, never accepted from a customer.
  const cleanNotes = input.notes.split("\n").filter((line) =>
    !/^\s*(?:Booking total:|Travel fee:)/i.test(line),
  ).join("\n").trim();
  if (!isLuxeSlug(input.slug)) {
    return { totalCents: input.servicePriceCents + input.addOnTotalCents, notes: input.notes };
  }
  if (!input.location) throw new Error("Please select your appointment location.");
  if (/[\r\n]/.test(input.location.address)) {
    throw new Error("Please enter your travel address on one line.");
  }
  if (input.location.mode === "travel" && input.location.address.trim().length <= 4) {
    throw new Error("Please enter your travel appointment address.");
  }
  const fee = luxeTravelFeeCents(input.location.mode);
  const totalCents = input.servicePriceCents + fee;
  const customerNotes = cleanNotes.split("\n").filter((line) => !/^\s*Location:/i.test(line)).join("\n").trim();
  return {
    totalCents,
    notes: [
      luxeLocationNote(input.location.mode, input.location.address),
      customerNotes,
      fee ? `Travel fee: $${(fee / 100).toFixed(2)}` : "",
      `Booking total: ${input.currency.toUpperCase()} ${(totalCents / 100).toFixed(2)}`,
    ].filter(Boolean).join("\n"),
  };
}

/** Only new bookings with a saved price get a snapshot; never reprice legacy appointments. */
export function appointmentPriceCents(notes: string | null | undefined, servicePriceCents: number): number {
  const match = /^Booking total: [A-Z]{3} (\d+)\.(\d{2})$/m.exec(notes ?? "");
  if (!match) return servicePriceCents;
  const cents = Number(match[1]) * 100 + Number(match[2]);
  return Number.isSafeInteger(cents) ? cents : servicePriceCents;
}

export function bookingDepositCents(basePriceCents: number, settings: {
  depositType: string; depositAmountCents: number; depositPercent: number;
}): number {
  if (settings.depositType === "full") return basePriceCents;
  if (settings.depositType === "deposit") {
    if (settings.depositAmountCents > 0) return settings.depositAmountCents;
    if (settings.depositPercent > 0) return Math.round(basePriceCents * settings.depositPercent / 100);
  }
  return 0;
}