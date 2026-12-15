// Server-only: deposits collected on the platform's Stripe account (through the
// Lovable gateway) for the operator's own storefront.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isOwnerPlatformAdmin } from "@/lib/platform-admin-guard";
import { createStripeClient, type StripeEnv } from "@/lib/stripe.server";
import { depositSessionConfirms, platformStripeAllowed } from "@/lib/platform-deposit";

/**
 * The payment environment is fixed by the build (preview = test, published =
 * live) and never taken from the browser, so a visitor cannot pay a real
 * booking with a test card.
 */
export function serverPaymentsEnv(): StripeEnv {
  const token = import.meta.env.VITE_PAYMENTS_CLIENT_TOKEN as string | undefined;
  if (token?.startsWith("pk_test_")) return "sandbox";
  if (token?.startsWith("pk_live_")) return "live";
  throw new Error("Card payments are not configured for this site yet.");
}

export async function loadPlatformDepositSettings(workspaceId: string) {
  const [{ data: settings }, { data: ws }] = await Promise.all([
    supabaseAdmin
      .from("workspace_payment_settings")
      .select("provider, connection_status, deposit_type, deposit_amount_cents, deposit_percent, currency")
      .eq("workspace_id", workspaceId)
      .maybeSingle(),
    supabaseAdmin
      .from("workspaces")
      .select("name, owner_id, storefront_enabled, suspended_at")
      .eq("id", workspaceId)
      .maybeSingle(),
  ]);
  if (!settings || !ws) return null;
  const ok = platformStripeAllowed({
    provider: settings.provider,
    connectionStatus: settings.connection_status,
    depositType: settings.deposit_type,
    ownerIsPlatformAdmin: await isOwnerPlatformAdmin(supabaseAdmin, ws.owner_id),
    storefrontEnabled: Boolean(ws.storefront_enabled),
    suspended: Boolean(ws.suspended_at),
  });
  return ok ? { settings, workspaceName: ws.name as string } : null;
}

export async function retrieveDepositSession(sessionId: string) {
  return createStripeClient(serverPaymentsEnv()).checkout.sessions.retrieve(sessionId);
}

/**
 * Confirms the pending appointment once, then notifies. Safe to call from both
 * the return page and the Stripe webhook: only the call that flips the status
 * sends the email and texts.
 */
export async function confirmPaidDepositAppointment(appointmentId: string): Promise<void> {
  const { data: flipped, error } = await supabaseAdmin
    .from("appointments")
    .update({ status: "confirmed" })
    .eq("id", appointmentId)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(error.message);
  if (!flipped?.length) return;

  try {
    const { sendAppointmentEmails } = await import("@/lib/email/appointment-emails.server");
    await sendAppointmentEmails(appointmentId);
  } catch (e) {
    console.error("[platform-deposit] email dispatch failed", e);
  }
  try {
    const { sendBookingConfirmedSms } = await import("@/lib/sms/booking-sms.server");
    await sendBookingConfirmedSms(appointmentId);
  } catch (e) {
    console.error("[platform-deposit] sms dispatch failed", e);
  }
}

/** Webhook entry: the event is already signature-verified. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function confirmDepositFromWebhookSession(session: any): Promise<void> {
  const appointmentId = session?.metadata?.appointment_id as string | undefined;
  if (!appointmentId) return;
  const { data: appt } = await supabaseAdmin
    .from("appointments")
    .select("id, deposit_cents")
    .eq("id", appointmentId)
    .maybeSingle();
  if (!appt) {
    console.error("[platform-deposit] paid deposit for a missing appointment", appointmentId, session?.id);
    return;
  }
  if (!depositSessionConfirms(session, appointmentId, Number(appt.deposit_cents ?? 0))) return;
  await confirmPaidDepositAppointment(appointmentId);
}
