import { describe, expect, it } from "vitest";
import { bookingDepositCents, prepareBookingPrice } from "./booking-price";
import { depositLineLabel, depositSessionConfirms, platformStripeAllowed, PENDING_HOLD_MS, DEPOSIT_SESSION_LIFETIME_MS } from "./platform-deposit";

const allowed = {
  provider: "platform_stripe", connectionStatus: "connected", depositType: "deposit",
  ownerIsPlatformAdmin: true, storefrontEnabled: true, suspended: false,
};
const paid = {
  status: "complete", payment_status: "paid", amount_total: 2500,
  metadata: { kind: "booking_deposit", appointment_id: "appt-1" },
};

describe("platform Stripe deposits", () => {
  it("is available only to the master admin's own storefront", () => {
    expect(platformStripeAllowed(allowed)).toBe(true);
    expect(platformStripeAllowed({ ...allowed, ownerIsPlatformAdmin: false })).toBe(false);
    expect(platformStripeAllowed({ ...allowed, storefrontEnabled: false })).toBe(false);
    expect(platformStripeAllowed({ ...allowed, suspended: true })).toBe(false);
    expect(platformStripeAllowed({ ...allowed, provider: "stripe" })).toBe(false);
    expect(platformStripeAllowed({ ...allowed, connectionStatus: "disconnected" })).toBe(false);
    expect(platformStripeAllowed({ ...allowed, depositType: "none" })).toBe(false);
  });

  it("keeps the Luxe deposit at $25 with and without the $50 travel fee", () => {
    const settings = { depositType: "deposit", depositAmountCents: 2500, depositPercent: 0 };
    const base = { slug: "luxeallureartistry", servicePriceCents: 7500, currency: "USD", addOnTotalCents: 0, notes: "" };
    const studio = prepareBookingPrice({ ...base, location: { mode: "studio", address: "" } });
    const travel = prepareBookingPrice({ ...base, location: { mode: "travel", address: "123 Main St, Orlando, FL" } });
    expect(travel.totalCents - studio.totalCents).toBe(5000);
    expect(bookingDepositCents(studio.totalCents, settings)).toBe(2500);
    expect(bookingDepositCents(travel.totalCents, settings)).toBe(2500);
  });

  it("confirms a booking only for its own paid deposit", () => {
    expect(depositSessionConfirms(paid, "appt-1", 2500)).toBe(true);
    expect(depositSessionConfirms({ ...paid, payment_status: "unpaid" }, "appt-1", 2500)).toBe(false);
    expect(depositSessionConfirms({ ...paid, status: "open" }, "appt-1", 2500)).toBe(false);
    expect(depositSessionConfirms({ ...paid, status: "expired" }, "appt-1", 2500)).toBe(false);
    expect(depositSessionConfirms(paid, "appt-2", 2500)).toBe(false);
    expect(depositSessionConfirms({ ...paid, amount_total: 100 }, "appt-1", 2500)).toBe(false);
    expect(depositSessionConfirms({ ...paid, metadata: { appointment_id: "appt-1" } }, "appt-1", 2500)).toBe(false);
    expect(depositSessionConfirms(null, "appt-1", 2500)).toBe(false);
  });

  it("holds the slot longer than the checkout stays open", () => {
    expect(PENDING_HOLD_MS).toBeGreaterThan(DEPOSIT_SESSION_LIFETIME_MS);
    expect(DEPOSIT_SESSION_LIFETIME_MS).toBeGreaterThanOrEqual(30 * 60 * 1000);
  });

  it("labels the charge so it stands apart from plan payments", () => {
    expect(depositLineLabel("Luxe Allure Artistry", "Soft Glam", "deposit")).toBe("Luxe Allure Artistry deposit - Soft Glam");
  });
});
