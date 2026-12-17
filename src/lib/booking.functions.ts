import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { normalizePhoneToE164 } from "@/lib/phone";
import { isStorefrontBlocked } from "@/lib/platform-admin-guard";
import { zonedTimeToUtc } from "@/lib/timezone";
import { canonicalizeBookingSlug, isLuxeSlug, LUXE_CANONICAL_SLUG } from "@/lib/luxe-booking-locations";
import { prepareBookingPrice, bookingDepositCents } from "@/lib/booking-price";
import {
  dateBlockedRanges,
  generateSlotMinutes,
  isInsideOpenWindow,
  isOverlappingBlocked,
  recurringBlockedRanges,
  specialHoursWindows,
} from "@/lib/schedule-blocks";
import {
  DEPOSIT_SESSION_KIND, DEPOSIT_SESSION_LIFETIME_MS, PENDING_HOLD_MS,
  depositLineLabel, depositSessionConfirms, platformStripeAllowed,
} from "@/lib/platform-deposit";
import { isOwnerPlatformAdmin } from "@/lib/platform-admin-guard";
import {
  confirmPaidDepositAppointment, loadPlatformDepositSettings, retrieveDepositSession, serverPaymentsEnv,
} from "@/lib/platform-deposit.server";
import { createStripeClient, getStripeErrorMessage } from "@/lib/stripe.server";

export const getBookingWorkspace = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ slug: z.string().min(1).max(120) }).parse(input))
  .handler(async ({ data }) => {
    const lookupSlug = canonicalizeBookingSlug(data.slug);
    const { data: ws, error } = await supabaseAdmin
      .from("workspaces")
      .select("id, name, slug, timezone, theme_config, owner_id, storefront_enabled, business_address")
      .eq("slug", lookupSlug)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const empty = {
      workspace: null,
      services: [],
      providers: [],
      serviceProviders: [],
      categories: [],
      lengthOptions: [],
      hairColors: [],
      payment: null,
    };
    if (!ws) return empty;
    // Platform-admin (master operator) workspaces never take public bookings.
    if (await isStorefrontBlocked(supabaseAdmin, ws)) return empty;

    const [
      { data: services },
      { data: members },
      { data: links },
      { data: categories },
      { data: lengthOptions },
      { data: hairColors },
      { data: paySettings },
    ] = await Promise.all([
      supabaseAdmin
        .from("services")
        .select(
          "id, name, description, duration_minutes, price_cents, currency, category_id, image_url",
        )
        .eq("workspace_id", ws.id)
        .eq("is_active", true)
        .order("created_at", { ascending: true }),
      supabaseAdmin
        .from("workspace_members")
        .select("id, user_id, role")
        .eq("workspace_id", ws.id)
        .eq("is_active", true),
      supabaseAdmin
        .from("service_providers")
        .select("service_id, member_id")
        .eq("workspace_id", ws.id),
      supabaseAdmin
        .from("service_categories")
        .select("id, name, description, sort_order, image_url")
        .eq("workspace_id", ws.id)
        .eq("active", true)
        .order("sort_order", { ascending: true }),
      supabaseAdmin
        .from("service_length_options")
        .select("id, name, duration_min, price_cents, sort_order")
        .eq("workspace_id", ws.id)
        .eq("active", true)
        .order("sort_order", { ascending: true }),
      supabaseAdmin
        .from("service_hair_colors")
        .select("id, code, label, swatch_hex, sort_order")
        .eq("workspace_id", ws.id)
        .eq("active", true)
        .order("sort_order", { ascending: true }),
      supabaseAdmin
        .from("workspace_payment_settings")
        .select("provider, connection_status, deposit_type, deposit_amount_cents, deposit_percent, currency")
        .eq("workspace_id", ws.id)
        .maybeSingle(),
    ]);

    const userIds = (members ?? []).map((m) => m.user_id);
    const { data: profs } = userIds.length
      ? await supabaseAdmin.from("profiles").select("id, full_name").in("id", userIds)
      : { data: [] as { id: string; full_name: string | null }[] };
    const profMap = new Map((profs ?? []).map((p) => [p.id, p.full_name]));

    const providers = (members ?? []).map((m) => ({
      member_id: m.id,
      name: profMap.get(m.user_id) ?? "Team member",
    }));

    // Only expose a deposit requirement when a provider is actually connected
    // and the tenant configured a non-zero deposit.
    const ps = paySettings as
      | {
          provider: string;
          connection_status: string;
          deposit_type: string;
          deposit_amount_cents: number;
          deposit_percent: number;
          currency: string | null;
        }
      | null;
    // The platform's own Stripe account is offered only on the operator's storefront.
    const platformStripe = ps
      ? platformStripeAllowed({
          provider: ps.provider,
          connectionStatus: ps.connection_status,
          depositType: ps.deposit_type,
          ownerIsPlatformAdmin: await isOwnerPlatformAdmin(supabaseAdmin, ws.owner_id),
          storefrontEnabled: Boolean(ws.storefront_enabled),
          suspended: false,
        })
      : false;
    const payment =
      ps &&
      ps.provider &&
      // Only providers with an implemented deposit-checkout path may surface a
      // deposit requirement. PayPal has no Orders/Checkout flow wired up yet, so
      // exposing it would promise a "deposit" the booking flow never collects.
      (ps.provider === "stripe" || ps.provider === "square" || platformStripe) &&
      ps.connection_status === "connected" &&
      ps.deposit_type &&
      ps.deposit_type !== "none"
        ? {
            provider: ps.provider,
            depositType: ps.deposit_type,
            depositAmountCents: Number(ps.deposit_amount_cents ?? 0),
            depositPercent: Number(ps.deposit_percent ?? 0),
            currency: ps.currency ?? "USD",
          }
        : null;

    const { data: waitlistEnabled } = await supabaseAdmin.rpc("workspace_has_feature", {
      _workspace_id: ws.id,
      _feature: "waitlist_bidding",
    });

    return {
      workspace: ws,
      services: services ?? [],
      providers,
      serviceProviders: links ?? [],
      categories: categories ?? [],
      lengthOptions: lengthOptions ?? [],
      hairColors: hairColors ?? [],
      payment,
      waitlistEnabled: Boolean(waitlistEnabled),
    };
  });

export const getBookingSlots = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({
      workspaceId: z.string().uuid(),
      memberIds: z.array(z.string().uuid()).min(1),
      durationMinutes: z.number().int().min(5).max(720),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    // Every wall-clock time below is interpreted in the workspace's timezone,
    // not the (UTC) server clock.
    const { data: wsTz } = await supabaseAdmin
      .from("workspaces")
      .select("timezone")
      .eq("id", data.workspaceId)
      .maybeSingle();
    const tz = wsTz?.timezone || "UTC";
    const dayStart = zonedTimeToUtc(data.date, "00:00", tz);
    const dayEnd = new Date(zonedTimeToUtc(data.date, "00:00", tz).getTime() + 24 * 3600_000);
    const dow = new Date(`${data.date}T12:00:00Z`).getUTCDay();
    const [
      { data: avail },
      { data: appts },
      { data: exceptions },
      { data: recurring },
      { data: specialHours },
    ] = await Promise.all([
      supabaseAdmin
        .from("provider_availability")
        .select("member_id, start_time, end_time, day_of_week")
        .eq("workspace_id", data.workspaceId)
        .in("member_id", data.memberIds)
        .eq("day_of_week", dow),
      supabaseAdmin
        .from("appointments")
        .select("provider_id, start_at, end_at, status")
        .eq("workspace_id", data.workspaceId)
        .in("provider_id", data.memberIds)
        // Widen by a day on each side so long appointments crossing the local
        // day boundary are still considered for conflicts.
        .gte("end_at", new Date(dayStart.getTime() - 24 * 3600_000).toISOString())
        .lt("start_at", dayEnd.toISOString())
        .neq("status", "cancelled"),
      supabaseAdmin
        .from("schedule_exceptions")
        .select("block_date, start_time, end_time")
        .eq("workspace_id", data.workspaceId)
        .eq("block_date", data.date),
      supabaseAdmin
        .from("workspace_recurring_blocks")
        .select("day_of_week, start_time, end_time, label, active")
        .eq("workspace_id", data.workspaceId)
        .eq("day_of_week", dow)
        .eq("active", true),
      supabaseAdmin
        .from("workspace_special_hours")
        .select("date, start_time, end_time, label, active")
        .eq("workspace_id", data.workspaceId)
        .eq("date", data.date)
        .eq("active", true),
    ]);



    const toMin = (t: string) => {
      const [h, m] = t.split(":").map(Number);
      return h * 60 + m;
    };
    const slots: { time: string; member_id: string }[] = [];
    const seenTimes = new Set<string>();

    // Special hours the owner set for this exact date replace the week's
    // booking hours, and the weekly repeating blocks stand down for the day so
    // a work schedule cannot close a window that was opened on purpose.
    const specialWindows = specialHoursWindows(specialHours ?? []);
    const hasSpecialHours = specialWindows.length > 0;

    // Closed windows for this date: one-date blocks from the calendar (a block
    // with null start/end covers the entire day) plus, on a normal day, the
    // weekly repeating blocks saved on the Availability page.
    const blockedRanges = hasSpecialHours
      ? dateBlockedRanges(exceptions ?? [])
      : [...dateBlockedRanges(exceptions ?? []), ...recurringBlockedRanges(recurring ?? [], dow)];

    // Where the day's bookable time comes from: the special hours, offered to
    // every selected provider, otherwise each provider's own weekly hours.
    const dayWindows = hasSpecialHours
      ? data.memberIds.flatMap((member_id) => specialWindows.map((w) => ({ member_id, ...w })))
      : (avail ?? []).map((a) => ({
          member_id: a.member_id,
          start: toMin(a.start_time),
          end: toMin(a.end_time),
        }));

    for (const w of dayWindows) {
      const memberAppts = (appts ?? []).filter((p) => p.provider_id === w.member_id);
      for (const m of generateSlotMinutes(w.start, w.end, data.durationMinutes, blockedRanges)) {
        const hh = String(Math.floor(m / 60)).padStart(2, "0");
        const mm = String(m % 60).padStart(2, "0");
        const slotStart = zonedTimeToUtc(data.date, `${hh}:${mm}`, tz).getTime();

        const slotEnd = slotStart + data.durationMinutes * 60000;
        const conflict = memberAppts.some((ap) => {
          const s = new Date(ap.start_at).getTime();
          const e = new Date(ap.end_at).getTime();
          return s < slotEnd && e > slotStart;
        });
        if (conflict) continue;
        const key = `${hh}:${mm}-${w.member_id}`;
        if (seenTimes.has(key)) continue;
        seenTimes.add(key);
        if (slotStart > Date.now()) slots.push({ time: `${hh}:${mm}`, member_id: w.member_id });
      }
    }
    slots.sort((a, b) => a.time.localeCompare(b.time));
    return { slots };
  });

const addOnSchema = z
  .array(z.object({ name: z.string().max(120), priceCents: z.number().int().min(0) }))
  .max(20)
  .optional()
  .default([]);

const bookingInput = z.object({
  workspaceId: z.string().uuid(),
  serviceId: z.string().uuid(),
  providerMemberId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().min(6).max(20),
  notes: z.string().trim().max(1000).optional().default(""),
  addOns: addOnSchema,
  luxeLocation: z.object({
    mode: z.enum(["studio", "lakeland", "travel"]),
    address: z.string().trim().max(500).refine((address) => !/[\r\n]/.test(address), "Please enter your travel address on one line.").default(""),
  }).optional(),
});

type BookingInput = z.infer<typeof bookingInput>;

// Validates availability, resolves the customer, and inserts the appointment
// with the given status. Shared by the direct-confirm and deposit flows.
async function prepareAndInsertAppointment(data: BookingInput, status: "confirmed" | "pending") {
  // Normalize the customer number to E.164 up front so the stored record is
  // always Twilio-ready; reject anything that can't form a valid number
  // before any payment redirect or appointment insert happens.
  const phoneE164 = normalizePhoneToE164(data.phone);
  if (!phoneE164) {
    throw new Error("Please enter a valid mobile number (e.g. (555) 123-4567 or +1 555 123 4567).");
  }

  const { data: wsRow } = await supabaseAdmin
    .from("workspaces")
    .select("suspended_at, owner_id, storefront_enabled, timezone, slug")
    .eq("id", data.workspaceId)
    .maybeSingle();
  if (wsRow?.suspended_at) throw new Error("This business is not currently accepting bookings.");
  if (await isStorefrontBlocked(supabaseAdmin, wsRow)) {
    throw new Error("This business is not currently accepting bookings.");
  }
  const tz = wsRow?.timezone || "UTC";
  if (!wsRow) throw new Error("This business is not currently accepting bookings.");

  const { data: svc, error: svcErr } = await supabaseAdmin
    .from("services")
    .select("id, name, duration_minutes, price_cents, currency, workspace_id, is_active")
    .eq("id", data.serviceId)
    .eq("workspace_id", data.workspaceId)
    .maybeSingle();
  if (svcErr) throw new Error(svcErr.message);
  if (!svc || !svc.is_active) throw new Error("Service unavailable");

  // Compose notes with add-ons so providers + emails can surface them.
  const bookingAddOns = isLuxeSlug(wsRow.slug) ? [] : data.addOns;
  const addOnLabel = bookingAddOns
    .map((a) => (a.priceCents ? `${a.name} (+$${(a.priceCents / 100).toFixed(0)})` : a.name))
    .join(", ");
  const submittedNotes = [data.notes || null, addOnLabel ? `Add-ons: ${addOnLabel}` : null]
    .filter(Boolean)
    .join("\n") || null;
  const price = prepareBookingPrice({
    slug: wsRow.slug,
    servicePriceCents: svc.price_cents ?? 0,
    currency: svc.currency || "USD",
    addOnTotalCents: bookingAddOns.reduce((sum, addOn) => sum + addOn.priceCents, 0),
    notes: submittedNotes ?? "",
    ...(data.luxeLocation ? { location: data.luxeLocation } : {}),
  });


  // The picked date/time is wall-clock in the workspace's timezone.
  const startIso = zonedTimeToUtc(data.date, data.time, tz).toISOString();
  const endIso = new Date(new Date(startIso).getTime() + svc.duration_minutes * 60000).toISOString();


  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };

  // Owner time-off blocks for this date, plus the weekly repeating blocks that
  // fall on this weekday. Special hours set for this exact date replace the
  // week's hours and stand the repeating blocks down for the day.
  const dayOfWeek = new Date(`${data.date}T12:00:00Z`).getUTCDay();
  const [{ data: blocks }, { data: recurringBlocks }, { data: specialHours }] = await Promise.all([
    supabaseAdmin
      .from("schedule_exceptions")
      .select("start_time, end_time")
      .eq("workspace_id", data.workspaceId)
      .eq("block_date", data.date),
    supabaseAdmin
      .from("workspace_recurring_blocks")
      .select("day_of_week, start_time, end_time, label, active")
      .eq("workspace_id", data.workspaceId)
      .eq("day_of_week", dayOfWeek)
      .eq("active", true),
    supabaseAdmin
      .from("workspace_special_hours")
      .select("date, start_time, end_time, label, active")
      .eq("workspace_id", data.workspaceId)
      .eq("date", data.date)
      .eq("active", true),
  ]);
  const slotStartMin = toMin(data.time);
  const slotEndMin = slotStartMin + svc.duration_minutes;
  const specialWindows = specialHoursWindows(specialHours ?? []);
  const isBlocked = isOverlappingBlocked(slotStartMin, slotEndMin, specialWindows.length
    ? dateBlockedRanges(blocks ?? [])
    : [...dateBlockedRanges(blocks ?? []), ...recurringBlockedRanges(recurringBlocks ?? [], dayOfWeek)]);
  if (isBlocked) throw new Error("That time is no longer available. Please pick another slot.");
  // A date with special hours is only bookable inside them, so a slot that
  // slipped through from the week's hours is still refused here.
  if (specialWindows.length && !isInsideOpenWindow(slotStartMin, slotEndMin, specialWindows)) {
    throw new Error("That time is no longer available. Please pick another slot.");
  }

  // Conflict re-check (ignore pending holds older than the checkout lifetime so
  // abandoned deposit checkouts don't block the slot forever).
  const { data: conflict } = await supabaseAdmin
    .from("appointments")
    .select("id, status, created_at")
    .eq("workspace_id", data.workspaceId)
    .eq("provider_id", data.providerMemberId)
    .neq("status", "cancelled")
    .lt("start_at", endIso)
    .gt("end_at", startIso);
  const active = (conflict ?? []).filter((c) => {
    if (c.status !== "pending") return true;
    return Date.now() - new Date(c.created_at as string).getTime() < PENDING_HOLD_MS;
  });
  if (active.length) throw new Error("That time was just booked. Please pick another slot.");

  // Find or create customer.
  const fullName = `${data.firstName} ${data.lastName}`.trim();
  const { data: existing } = await supabaseAdmin
    .from("customers")
    .select("id, require_prepay, phone")
    .eq("workspace_id", data.workspaceId)
    .eq("email", data.email)
    .maybeSingle();

  let customerId = existing?.id as string | undefined;
  let requirePrepay = Boolean(existing?.require_prepay);
  if (!customerId) {
    const { data: ins, error: insErr } = await supabaseAdmin
      .from("customers")
      .insert({ workspace_id: data.workspaceId, full_name: fullName, email: data.email, phone: phoneE164 })
      .select("id")
      .single();
    if (insErr) throw new Error(insErr.message);
    customerId = ins.id;
  } else if (existing?.phone !== phoneE164) {
    // Keep the stored number in sync with what the customer just entered -
    // backfills missing numbers and upgrades legacy formatted values to E.164.
    await supabaseAdmin.from("customers").update({ phone: phoneE164 }).eq("id", customerId);
  }

  // No-show prepay only applies on Enterprise workspaces with the feature.
  if (requirePrepay) {
    const { data: hasFeature } = await supabaseAdmin.rpc("workspace_has_feature", {
      _workspace_id: data.workspaceId,
      _feature: "no_show_prepay",
    });
    requirePrepay = Boolean(hasFeature);
  }


  const { data: appt, error: apptErr } = await supabaseAdmin
    .from("appointments")
    .insert({
      workspace_id: data.workspaceId,
      service_id: data.serviceId,
      provider_id: data.providerMemberId,
      customer_id: customerId,
      start_at: startIso,
      end_at: endIso,
      status,
      notes: price.notes || null,
    })
    .select("id")
    .single();
  if (apptErr) throw new Error(apptErr.message);

  return {
    appointmentId: appt.id as string,
    startIso,
    endIso,
    service: svc,
    basePriceCents: price.totalCents,
    requirePrepay,
  };
}

export const createBooking = createServerFn({ method: "POST" })
  .inputValidator((input) => bookingInput.parse(input))
  .handler(async ({ data }) => {
    // No public caller may bypass a configured platform deposit by calling the
    // free-booking function instead of opening checkout.
    const platform = await loadPlatformDepositSettings(data.workspaceId);
    if (platform) throw new Error("Please pay the deposit to book this appointment.");
    // Booking stays pending until the client confirms by replying YES to the
    // text message. Inserting as "pending" skips the confirmed-only email
    // webhook; we send the booking-request + owner-alert SMS directly here.
    const res = await prepareAndInsertAppointment(data, "pending");
    let requestSent = false;
    try {
      const { sendBookingSms } = await import("@/lib/sms/booking-sms.server");
      requestSent = await sendBookingSms(res.appointmentId);
    } catch (err) {
      console.error("[createBooking] SMS dispatch failed", err);
    }

    if (!requestSent) {
      // No YES/NO text went out (plan not eligible, no phone, Twilio failure),
      // so nothing could ever promote this booking. Confirm it directly and
      // fall back to the email confirmation + owner alert.
      try {
        await supabaseAdmin
          .from("appointments")
          .update({ status: "confirmed" })
          .eq("id", res.appointmentId)
          .eq("status", "pending");
        const { sendAppointmentEmails } = await import("@/lib/email/appointment-emails.server");
        await sendAppointmentEmails(res.appointmentId);
      } catch (err) {
        console.error("[createBooking] fallback confirmation failed", err);
      }
      return { ok: true, start_at: res.startIso, end_at: res.endIso, pending: false };
    }

    return { ok: true, start_at: res.startIso, end_at: res.endIso, pending: true };
  });

function computeDepositCents(
  basePriceCents: number,
  settings: { depositType: string; depositAmountCents: number; depositPercent: number },
): number {
  return bookingDepositCents(basePriceCents, settings);
}

// Creates a pending appointment and a Stripe Checkout Session on the TENANT's
// own Stripe account (direct api.stripe.com call with their secret key).
export const createDepositCheckout = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    bookingInput.extend({ origin: z.string().url().max(500), slug: z.string().min(1).max(120) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { data: settings } = await supabaseAdmin
      .from("workspace_payment_settings")
      .select("provider, connection_status, deposit_type, deposit_amount_cents, deposit_percent, currency")
      .eq("workspace_id", data.workspaceId)
      .maybeSingle();
    if (
      !settings ||
      settings.provider !== "stripe" ||
      settings.connection_status !== "connected" ||
      settings.deposit_type === "none"
    ) {
      throw new Error("This business isn't set up to collect deposits via card.");
    }

    const { data: creds } = await supabaseAdmin
      .from("workspace_payment_credentials")
      .select("stripe_secret_key")
      .eq("workspace_id", data.workspaceId)
      .maybeSingle();
    const secretKey = creds?.stripe_secret_key;
    if (!secretKey) throw new Error("This business hasn't finished connecting its payment account.");

    const inserted = await prepareAndInsertAppointment(data, "pending");
    const currency = (settings.currency || inserted.service.currency || "USD").toLowerCase();
    const depositCents = computeDepositCents(inserted.basePriceCents, {
      depositType: inserted.requirePrepay ? "full" : settings.deposit_type,
      depositAmountCents: Number(settings.deposit_amount_cents ?? 0),
      depositPercent: Number(settings.deposit_percent ?? 0),
    });
    if (depositCents < 50) throw new Error("The configured deposit amount is too small to charge.");

    const origin = data.origin.replace(/\/$/, "");
    const returnBase = isLuxeSlug(data.slug)
      ? `${origin}/${LUXE_CANONICAL_SLUG}`
      : `${origin}/booking/${data.slug}`;
    const successUrl = `${returnBase}?appt=${inserted.appointmentId}&session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${returnBase}?appt=${inserted.appointmentId}&deposit=cancelled`;
    const label =
      settings.deposit_type === "full" ? `${inserted.service.name}` : `Deposit - ${inserted.service.name}`;

    const params = new URLSearchParams();
    params.set("mode", "payment");
    params.set("success_url", successUrl);
    params.set("cancel_url", cancelUrl);
    params.set("customer_email", data.email);
    params.set("line_items[0][quantity]", "1");
    params.set("line_items[0][price_data][currency]", currency);
    params.set("line_items[0][price_data][unit_amount]", String(depositCents));
    params.set("line_items[0][price_data][product_data][name]", label);
    params.set("payment_intent_data[description]", label);
    params.set("metadata[appointment_id]", inserted.appointmentId);

    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params,
    });
    const json = (await res.json().catch(() => ({}))) as {
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.url) {
      // Roll back the pending hold so the slot frees up.
      await supabaseAdmin.from("appointments").delete().eq("id", inserted.appointmentId);
      throw new Error(json.error?.message || "Could not start checkout. Please try again.");
    }

    return { url: json.url, appointmentId: inserted.appointmentId, depositCents };
  });

// ---------------------------------------------------------------------------
// Deposit on the platform's own Stripe account (operator storefront only).
// The card form is embedded in the booking page; nothing is redirected.
// ---------------------------------------------------------------------------
type PlatformDepositResult =
  | { clientSecret: string; sessionId: string; appointmentId: string; depositCents: number; currency: string }
  | { error: string };

export const createPlatformDepositCheckout = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    bookingInput.extend({ origin: z.string().url().max(500), slug: z.string().min(1).max(120) }).parse(input),
  )
  .handler(async ({ data }): Promise<PlatformDepositResult> => {
    const platform = await loadPlatformDepositSettings(data.workspaceId);
    if (!platform) return { error: "This business isn't set up to collect deposits by card." };
    const { settings, workspaceName } = platform;

    const inserted = await prepareAndInsertAppointment(data, "pending");
    const releaseHold = () =>
      supabaseAdmin.from("appointments").delete().eq("id", inserted.appointmentId).eq("status", "pending");
    try {
      const depositType = inserted.requirePrepay ? "full" : settings.deposit_type;
      const depositCents = computeDepositCents(inserted.basePriceCents, {
        depositType,
        depositAmountCents: Number(settings.deposit_amount_cents ?? 0),
        depositPercent: Number(settings.deposit_percent ?? 0),
      });
      if (depositCents < 50) {
        await releaseHold();
        return { error: "The configured deposit amount is too small to charge." };
      }
      const currency = (settings.currency || inserted.service.currency || "USD").toLowerCase();
      const label = depositLineLabel(workspaceName, inserted.service.name, depositType);

      // Recorded before checkout opens so an unpaid hold can never be confirmed
      // by a text reply and the paid amount can be checked against it.
      const { error: depErr } = await supabaseAdmin
        .from("appointments")
        .update({ deposit_cents: depositCents })
        .eq("id", inserted.appointmentId);
      if (depErr) throw new Error(depErr.message);

      const origin = data.origin.replace(/\/$/, "");
      const returnBase = isLuxeSlug(data.slug)
        ? `${origin}/${LUXE_CANONICAL_SLUG}`
        : `${origin}/booking/${encodeURIComponent(data.slug)}`;
      const metadata = {
        kind: DEPOSIT_SESSION_KIND,
        appointment_id: inserted.appointmentId,
        booking_workspace_id: data.workspaceId,
      };

      const stripe = createStripeClient(serverPaymentsEnv());
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        ui_mode: "embedded_page",
        payment_method_types: ["card"],
        adaptive_pricing: { enabled: false },
        return_url: `${returnBase}?appt=${inserted.appointmentId}&deposit_session={CHECKOUT_SESSION_ID}`,
        customer_email: data.email,
        expires_at: Math.floor((Date.now() + DEPOSIT_SESSION_LIFETIME_MS) / 1000),
        line_items: [
          {
            quantity: 1,
            price_data: { currency, unit_amount: depositCents, product_data: { name: label } },
          },
        ],
        payment_intent_data: { description: label, metadata },
        metadata,
      });
      if (!session.client_secret) throw new Error("Stripe did not return a client secret");

      const { error: sessionErr } = await supabaseAdmin.from("booking_deposit_sessions").insert({
        appointment_id: inserted.appointmentId,
        stripe_session_id: session.id,
        environment: serverPaymentsEnv(),
        amount_cents: depositCents,
        currency,
      });
      if (sessionErr) {
        await stripe.checkout.sessions.expire(session.id);
        throw new Error(sessionErr.message);
      }
      return {
        clientSecret: session.client_secret,
        sessionId: session.id,
        appointmentId: inserted.appointmentId,
        depositCents,
        currency: currency.toUpperCase(),
      };
    } catch (error) {
      await releaseHold();
      console.error("[createPlatformDepositCheckout] failed", error);
      return { error: getStripeErrorMessage(error) };
    }
  });

const depositSessionRef = z.object({
  appointmentId: z.string().uuid(),
  sessionId: z.string().regex(/^cs_[A-Za-z0-9_]{10,250}$/),
});

// Verifies the embedded checkout with Stripe and confirms the booking.
export const confirmPlatformDepositBooking = createServerFn({ method: "POST" })
  .inputValidator((input) => depositSessionRef.parse(input))
  .handler(async ({ data }): Promise<{ ok: true; start_at: string } | { error: string }> => {
    const { data: appt } = await supabaseAdmin
      .from("appointments")
      .select("id, status, start_at, deposit_cents")
      .eq("id", data.appointmentId)
      .maybeSingle();
    if (!appt) return { error: "Booking not found." };
    const { data: record } = await supabaseAdmin.from("booking_deposit_sessions")
      .select("stripe_session_id, environment, amount_cents, currency")
      .eq("appointment_id", data.appointmentId).maybeSingle();
    if (!record || record.stripe_session_id !== data.sessionId || record.environment !== serverPaymentsEnv()) {
      return { error: "Payment does not match this booking." };
    }
    if (appt.status !== "pending" && appt.status !== "confirmed") return { error: "This booking is no longer active." };
    try {
      const session = await retrieveDepositSession(data.sessionId);
      if (session.currency !== record.currency || !depositSessionConfirms(session, data.appointmentId, record.amount_cents)) {
        return { error: "Your deposit hasn't been received yet. Please complete payment." };
      }
      await confirmPaidDepositAppointment(data.appointmentId);
      return { ok: true, start_at: appt.start_at as string };
    } catch (error) {
      console.error("[confirmPlatformDepositBooking] failed", error);
      return { error: getStripeErrorMessage(error) };
    }
  });

// The client backed out of the card form: close the checkout and free the slot.
export const releasePlatformDepositHold = createServerFn({ method: "POST" })
  .inputValidator((input) => depositSessionRef.parse(input))
  .handler(async ({ data }): Promise<{ released: boolean } | { error: string }> => {
    try {
      const { data: record } = await supabaseAdmin.from("booking_deposit_sessions")
        .select("stripe_session_id, environment")
        .eq("appointment_id", data.appointmentId).maybeSingle();
      if (!record || record.stripe_session_id !== data.sessionId || record.environment !== serverPaymentsEnv()) {
        return { released: false };
      }
      const stripe = createStripeClient(serverPaymentsEnv());
      const session = await stripe.checkout.sessions.retrieve(data.sessionId);
      if (
        session.metadata?.["kind"] !== DEPOSIT_SESSION_KIND ||
        session.metadata?.["appointment_id"] !== data.appointmentId
      ) {
        return { released: false };
      }
      // Paid in the meantime: keep the booking and let confirmation run.
      if (session.status === "complete") return { released: false };
      if (session.status === "open") await stripe.checkout.sessions.expire(session.id);
      await supabaseAdmin
        .from("appointments")
        .delete()
        .eq("id", data.appointmentId)
        .eq("status", "pending");
      return { released: true };
    } catch (error) {
      console.error("[releasePlatformDepositHold] failed", error);
      return { error: getStripeErrorMessage(error) };
    }
  });

// Verifies a completed Checkout Session and confirms the pending appointment.
export const confirmDepositBooking = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({ appointmentId: z.string().uuid(), sessionId: z.string().min(1).max(255) })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { data: appt } = await supabaseAdmin
      .from("appointments")
      .select("id, workspace_id, status, start_at, end_at")
      .eq("id", data.appointmentId)
      .maybeSingle();
    if (!appt) throw new Error("Booking not found.");
    if (appt.status === "confirmed") return { ok: true, start_at: appt.start_at, end_at: appt.end_at };

    const { data: creds } = await supabaseAdmin
      .from("workspace_payment_credentials")
      .select("stripe_secret_key")
      .eq("workspace_id", appt.workspace_id)
      .maybeSingle();
    const secretKey = creds?.stripe_secret_key;
    if (!secretKey) throw new Error("Payment account unavailable.");

    const res = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(data.sessionId)}`,
      { headers: { Authorization: `Bearer ${secretKey}` } },
    );
    const json = (await res.json().catch(() => ({}))) as {
      payment_status?: string;
      metadata?: { appointment_id?: string };
      error?: { message?: string };
    };
    if (!res.ok) throw new Error(json.error?.message || "Could not verify payment.");
    if (json.metadata?.appointment_id !== data.appointmentId) {
      throw new Error("Payment does not match this booking.");
    }
    if (json.payment_status !== "paid") {
      throw new Error("Your deposit hasn't been received yet. Please complete payment.");
    }

    const { error: updErr } = await supabaseAdmin
      .from("appointments")
      .update({ status: "confirmed" })
      .eq("id", data.appointmentId);
    if (updErr) throw new Error(updErr.message);

    try {
      const { sendAppointmentEmails } = await import("@/lib/email/appointment-emails.server");
      await sendAppointmentEmails(data.appointmentId);
    } catch (e) {
      console.error("[confirmDepositBooking] email dispatch failed", e);
    }
    try {
      const { sendBookingConfirmedSms } = await import("@/lib/sms/booking-sms.server");
      await sendBookingConfirmedSms(data.appointmentId);
    } catch (e) {
      console.error("[confirmDepositBooking] sms dispatch failed", e);
    }

    return { ok: true, start_at: appt.start_at, end_at: appt.end_at };
  });

// ---------------------------------------------------------------------------
// Square deposit flow (mirrors the Stripe path, on the TENANT's Square account)
// ---------------------------------------------------------------------------

function squareApiBase(environment: string | null | undefined): string {
  return environment === "sandbox"
    ? "https://connect.squareupsandbox.com"
    : "https://connect.squareup.com";
}

const SQUARE_VERSION = "2024-10-17";

// Creates a pending appointment and a Square hosted payment link for the deposit.
export const createSquareDepositCheckout = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    bookingInput.extend({ origin: z.string().url().max(500), slug: z.string().min(1).max(120) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { data: settings } = await supabaseAdmin
      .from("workspace_payment_settings")
      .select("provider, connection_status, deposit_type, deposit_amount_cents, deposit_percent, currency")
      .eq("workspace_id", data.workspaceId)
      .maybeSingle();
    if (
      !settings ||
      settings.provider !== "square" ||
      settings.connection_status !== "connected" ||
      settings.deposit_type === "none"
    ) {
      throw new Error("This business isn't set up to collect deposits via card.");
    }

    const { data: creds } = await supabaseAdmin
      .from("workspace_payment_credentials")
      .select("square_access_token, square_location_id, environment")
      .eq("workspace_id", data.workspaceId)
      .maybeSingle();
    const token = creds?.square_access_token;
    const locationId = creds?.square_location_id;
    if (!token || !locationId) {
      throw new Error("This business hasn't finished connecting its payment account.");
    }

    const inserted = await prepareAndInsertAppointment(data, "pending");
    const currency = (settings.currency || inserted.service.currency || "USD").toUpperCase();
    const depositCents = computeDepositCents(inserted.basePriceCents, {
      depositType: inserted.requirePrepay ? "full" : settings.deposit_type,
      depositAmountCents: Number(settings.deposit_amount_cents ?? 0),
      depositPercent: Number(settings.deposit_percent ?? 0),
    });
    if (depositCents < 1) throw new Error("The configured deposit amount is too small to charge.");

    const origin = data.origin.replace(/\/$/, "");
    const returnBase = isLuxeSlug(data.slug)
      ? `${origin}/${LUXE_CANONICAL_SLUG}`
      : `${origin}/booking/${data.slug}`;
    const redirectUrl = `${returnBase}?appt=${inserted.appointmentId}&square_order=${inserted.appointmentId}`;
    const label =
      settings.deposit_type === "full"
        ? `${inserted.service.name}`
        : `Deposit - ${inserted.service.name}`;

    const base = squareApiBase(creds?.environment);
    const res = await fetch(`${base}/v2/online-checkout/payment-links`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Square-Version": SQUARE_VERSION,
      },
      body: JSON.stringify({
        idempotency_key: `dep-${inserted.appointmentId}`,
        order: {
          location_id: locationId,
          reference_id: inserted.appointmentId,
          line_items: [
            {
              name: label,
              quantity: "1",
              base_price_money: { amount: depositCents, currency },
            },
          ],
        },
        checkout_options: {
          redirect_url: redirectUrl,
          ask_for_shipping_address: false,
        },
        payment_note: `Booking ${inserted.appointmentId}`,
      }),
    });
    const json = (await res.json().catch(() => ({}))) as {
      payment_link?: { url?: string; order_id?: string };
      errors?: { detail?: string }[];
    };
    if (!res.ok || !json.payment_link?.url) {
      await supabaseAdmin.from("appointments").delete().eq("id", inserted.appointmentId);
      throw new Error(json.errors?.[0]?.detail || "Could not start checkout. Please try again.");
    }

    // Persist the Square order id so confirmation can look it up directly
    // instead of scanning the location's recent orders.
    if (json.payment_link.order_id) {
      await supabaseAdmin
        .from("appointments")
        .update({ square_order_id: json.payment_link.order_id })
        .eq("id", inserted.appointmentId);
    }

    return { url: json.payment_link.url, appointmentId: inserted.appointmentId, depositCents };
  });

// Verifies a paid Square order and confirms the pending appointment.
export const confirmSquareDepositBooking = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({ appointmentId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { data: appt } = await supabaseAdmin
      .from("appointments")
      .select("id, workspace_id, status, start_at, end_at, deposit_cents, square_order_id")
      .eq("id", data.appointmentId)
      .maybeSingle();
    if (!appt) throw new Error("Booking not found.");
    if (appt.status === "confirmed") return { ok: true, start_at: appt.start_at, end_at: appt.end_at };

    const { data: creds } = await supabaseAdmin
      .from("workspace_payment_credentials")
      .select("square_access_token, square_location_id, environment")
      .eq("workspace_id", appt.workspace_id)
      .maybeSingle();
    const token = creds?.square_access_token;
    const locationId = creds?.square_location_id;
    if (!token || !locationId) throw new Error("Payment account unavailable.");

    const base = squareApiBase(creds?.environment);
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "Square-Version": SQUARE_VERSION,
    };

    type SquareOrder = {
      id: string;
      reference_id?: string;
      state?: string;
      net_amount_due_money?: { amount?: number };
      total_money?: { amount?: number };
    };

    let order: SquareOrder | undefined;

    if (appt.square_order_id) {
      // Preferred path: retrieve the exact order we created for this booking.
      const res = await fetch(`${base}/v2/orders/${appt.square_order_id}`, { headers });
      const json = (await res.json().catch(() => ({}))) as {
        order?: SquareOrder;
        errors?: { detail?: string }[];
      };
      if (!res.ok) throw new Error(json.errors?.[0]?.detail || "Could not verify payment.");
      order = json.order;
    } else {
      // Fallback for legacy rows without a stored order id: scan recent orders
      // and match on the reference_id we set when creating the link.
      const res = await fetch(`${base}/v2/orders/search`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          location_ids: [locationId],
          query: { filter: { state_filter: { states: ["COMPLETED", "OPEN"] } } },
          limit: 100,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        orders?: SquareOrder[];
        errors?: { detail?: string }[];
      };
      if (!res.ok) throw new Error(json.errors?.[0]?.detail || "Could not verify payment.");
      order = (json.orders ?? []).find((o) => o.reference_id === data.appointmentId);
    }

    if (!order) throw new Error("Your deposit hasn't been received yet. Please complete payment.");
    const paid = order.state === "COMPLETED" || (order.net_amount_due_money?.amount ?? 1) === 0;
    if (!paid) {
      throw new Error("Your deposit hasn't been received yet. Please complete payment.");
    }

    // Guard against under-/tampered payments: the order total must cover the
    // deposit we expected for this appointment.
    const expected = Number(appt.deposit_cents ?? 0);
    const orderTotal = Number(order.total_money?.amount ?? 0);
    if (expected > 0 && orderTotal < expected) {
      throw new Error("Your deposit hasn't been received yet. Please complete payment.");
    }

    const { error: updErr } = await supabaseAdmin
      .from("appointments")
      .update({ status: "confirmed" })
      .eq("id", data.appointmentId);
    if (updErr) throw new Error(updErr.message);

    try {
      const { sendAppointmentEmails } = await import("@/lib/email/appointment-emails.server");
      await sendAppointmentEmails(data.appointmentId);
    } catch (e) {
      console.error("[confirmSquareDepositBooking] email dispatch failed", e);
    }
    try {
      const { sendBookingConfirmedSms } = await import("@/lib/sms/booking-sms.server");
      await sendBookingConfirmedSms(data.appointmentId);
    } catch (e) {
      console.error("[confirmSquareDepositBooking] sms dispatch failed", e);
    }

    return { ok: true, start_at: appt.start_at, end_at: appt.end_at };
  });
