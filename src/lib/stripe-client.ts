// Browser-side Stripe.js loader for embedded checkout. Kept apart from
// `stripe.ts` so Stripe.js is only fetched when a card form actually opens.
import { loadStripe } from "@stripe/stripe-js/pure";
import type { Stripe } from "@stripe/stripe-js";

const clientToken = import.meta.env.VITE_PAYMENTS_CLIENT_TOKEN as string | undefined;

/** True only for the test token; a missing token is an error, never "live". */
export function isPaymentsTestMode(): boolean {
  return Boolean(clientToken?.startsWith("pk_test_"));
}

let stripePromise: Promise<Stripe | null> | null = null;

export function getStripe(): Promise<Stripe | null> {
  if (!stripePromise) {
    if (!clientToken?.startsWith("pk_test_") && !clientToken?.startsWith("pk_live_")) {
      throw new Error("Card payments are not configured for this site yet.");
    }
    stripePromise = loadStripe(clientToken);
  }
  return stripePromise;
}
