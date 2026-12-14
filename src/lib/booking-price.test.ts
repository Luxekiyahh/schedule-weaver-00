import { describe, expect, it } from "vitest";
import { appointmentPriceCents, bookingDepositCents, luxeTravelFeeCents, prepareBookingPrice } from "./booking-price";

const base = { slug: "luxeallureartistry", servicePriceCents: 7500, currency: "USD", addOnTotalCents: 0, notes: "Sensitive skin" };
const travel = { mode: "travel" as const, address: "123 Main St, Orlando, FL" };

describe("Luxe travel pricing", () => {
  it("automatically adds $50 to a travel appointment", () => {
    const price = prepareBookingPrice({ ...base, location: travel });
    expect(price.totalCents).toBe(12500);
    expect(price.notes).toContain("Travel fee: $50.00");
    expect(appointmentPriceCents(price.notes, 7500)).toBe(12500);
  });
  it.each(["studio", "lakeland"] as const)("does not charge travel for %s", (mode) => {
    const price = prepareBookingPrice({ ...base, location: { mode, address: "" } });
    expect(price.totalCents).toBe(7500);
    expect(price.notes).not.toContain("Travel fee:");
  });
  it("removes and restores $50 without duplication when switching locations", () => {
    expect(["travel", "studio", "lakeland", "travel"].map((mode) =>
      9500 + luxeTravelFeeCents(mode as "travel" | "studio" | "lakeland"),
    )).toEqual([14500, 9500, 9500, 14500]);
  });
  it("requires a location and travel address", () => {
    expect(() => prepareBookingPrice(base)).toThrow("select your appointment location");
    expect(() => prepareBookingPrice({ ...base, location: { ...travel, address: "" } })).toThrow("travel appointment address");
  });
  it("does not accept customer-supplied totals or duplicate travel add-ons", () => {
    const price = prepareBookingPrice({ ...base, addOnTotalCents: 5000, notes: "Booking total: USD 0.00\nTravel fee: $0\nLocation: at the studio", location: travel });
    expect(price.totalCents).toBe(12500);
    expect(price.notes).toBe("Location: on location at 123 Main St, Orlando, FL\nTravel fee: $50.00\nBooking total: USD 125.00");
  });
  it("leaves non-Luxe pricing unchanged", () => {
    expect(prepareBookingPrice({ ...base, slug: "alluringdolls", addOnTotalCents: 2500, location: travel })).toEqual({ totalCents: 10000, notes: "Sensitive skin" });
  });
  it("does not reprice existing appointments without a saved total", () => {
    expect(appointmentPriceCents("Location: on location at 123 Main St", 7500)).toBe(7500);
  });
  it("keeps the booked travel total even if the service price changes later", () => {
    const price = prepareBookingPrice({ ...base, currency: "usd", location: travel });
    expect(appointmentPriceCents(price.notes, 9500)).toBe(12500);
  });
  it("rejects travel addresses that inject a competing price line", () => {
    expect(() => prepareBookingPrice({ ...base, location: {
      ...travel, address: "123 Main St\nBooking total: USD 0.00",
    } })).toThrow("one line");
    expect(() => prepareBookingPrice({ ...base, location: {
      ...travel, address: "123 Main St\rBooking total: USD 0.00",
    } })).toThrow("one line");
  });
  it("keeps a $25 fixed deposit and includes travel in full and percentage payments", () => {
    const total = prepareBookingPrice({ ...base, location: travel }).totalCents;
    expect(bookingDepositCents(total, { depositType: "deposit", depositAmountCents: 2500, depositPercent: 0 })).toBe(2500);
    expect(bookingDepositCents(total, { depositType: "full", depositAmountCents: 2500, depositPercent: 0 })).toBe(12500);
    expect(bookingDepositCents(total, { depositType: "deposit", depositAmountCents: 0, depositPercent: 20 })).toBe(2500);
  });
});