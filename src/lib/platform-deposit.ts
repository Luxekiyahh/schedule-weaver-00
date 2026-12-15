/**
 * Booking deposits collected on the platform's own Stripe account instead of a
 * tenant's pasted keys. Pure rules live here so they can be tested.
 */
export const PLATFORM_STRIPE_PROVIDER = "platform_stripe";
export const DEPOSIT_SESSION_KIND = "booking_deposit";

/** Stripe's shortest allowed Checkout lifetime is 30 minutes. */
export const DEPOSIT_SESSION_LIFETIME_MS = 31 * 60 * 1000;
/** A pending hold must outlive its checkout so a slot is never sold twice. */
export const PENDING_HOLD_MS = DEPOSIT_SESSION_LIFETIME_MS + 60 * 1000;

/**
 * Only the operator's own storefront may route money into the platform Stripe
 * account. An ordinary tenant must never qualify, whatever its settings say.
 */
export function platformStripeAllowed(input: {
  provider: string | null | undefined;
  connectionStatus: string | null | undefined;
  depositType: string | null | undefined;
  ownerIsPlatformAdmin: boolean;
  storefrontEnabled: boolean;
  suspended: boolean;
}): boolean {
  return (
    input.provider === PLATFORM_STRIPE_PROVIDER &&
    input.connectionStatus === "connected" &&
    Boolean(input.depositType) &&
    input.depositType !== "none" &&
    input.ownerIsPlatformAdmin &&
    input.storefrontEnabled &&
    !input.suspended
  );
}

type DepositSession = {
  status?: string | null;
  payment_status?: string | null;
  amount_total?: number | null;
  metadata?: Record<string, string> | null;
};

/** A session confirms a booking only when it is this booking's paid deposit. */
export function depositSessionConfirms(
  session: DepositSession | null | undefined,
  appointmentId: string,
  expectedCents: number,
): boolean {
  if (!session || !appointmentId) return false;
  if (session.metadata?.["kind"] !== DEPOSIT_SESSION_KIND) return false;
  if (session.metadata?.["appointment_id"] !== appointmentId) return false;
  if (session.status !== "complete") return false;
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return false;
  if (expectedCents > 0 && Number(session.amount_total ?? 0) < expectedCents) return false;
  return true;
}

export function depositLineLabel(workspaceName: string, serviceName: string, depositType: string): string {
  return depositType === "full"
    ? `${workspaceName} - ${serviceName}`
    : `${workspaceName} deposit - ${serviceName}`;
}
