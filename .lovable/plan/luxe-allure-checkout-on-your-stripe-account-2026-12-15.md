# Luxe Allure checkout on your Stripe account

## What you will get
- Clients pay the $25 deposit by card right on the Luxe Allure booking page, without leaving it.
- The money goes to your existing Stripe account, the same one that receives ProcSchedule plan payments. Nothing to paste or connect.
- Each payment is labeled "Luxe Allure Artistry deposit - Soft Glam" (or Full Glam) so you can tell it apart from plan payments in Stripe.
- The appointment is only confirmed once the deposit is paid. Confirmation email and texts go out after payment, as they do today.
- Unchanged: the $25 flat deposit, the $50 travel fee, both studios, prices, photos and logo. The deposit stays $25 whether the client picks a studio or travel.

## What I found
- Luxe Allure has a $25 deposit saved, but its payment service is set to "none / disconnected", so the page hides checkout and shows "Request appointment".
- Your Stripe account is fully set up for real payments (all go-live steps complete), and the app already holds its test and live access.
- The only card deposit path today expects each business to paste its own Stripe keys, and it sends clients away to a Stripe page. Luxe Allure has no keys saved, so that path cannot run.
- Sign-in: your account (takiyah472@gmail.com) is confirmed, not blocked, and signed in successfully today at 17:43 UTC. The backend was in maintenance until 15:00 UTC, which matches when sign-in failed. If it still fails for you, tell me what the screen says and I will add it to this work.

## Steps
1. Add a "ProcSchedule Stripe" deposit option that only a workspace owned by a master admin can use, checked on the server, so no other business can route money into your account.
2. Switch Luxe Allure to that option and mark it connected, keeping the $25 deposit.
3. On "Pay deposit and book", hold the time slot as pending and show the card form inside the booking page, with a way to go back.
4. After payment, verify it with Stripe, confirm the appointment, and send the email and texts. If the client closes the tab right after paying, Stripe's notification to the app confirms it anyway.
5. If the client backs out before paying, release the held slot.
6. Show the test-payments notice on the preview only; procschedule.com takes real cards.
7. Add tests for the rules: only master-admin workspaces can use your account, the deposit is $25 with and without the travel fee, and an unpaid or mismatched payment never confirms a booking.
8. Check in the preview with a Stripe test card on both booking links, desktop and phone, then confirm other businesses' booking pages still behave as before.

## Technical details
- New provider value `platform_stripe` in `workspace_payment_settings` (migration: allow the value if a check constraint exists; update the Luxe row to `provider='platform_stripe'`, `connection_status='connected'`).
- `getBookingWorkspace` exposes a deposit for `platform_stripe` only when `isPlatformAdminWorkspace` holds; server functions repeat the check.
- New server functions in `booking.functions.ts`: `createPlatformDepositCheckout` (reuses `prepareAndInsertAppointment` and `bookingDepositCents`, creates a session through the gateway with `ui_mode: "embedded_page"`, `mode: "payment"`, inline `price_data`, `payment_intent_data.description`, `metadata.appointment_id`, `return_url` on `/luxeallureartistry`; returns `{ clientSecret }` or `{ error }`), `confirmPlatformDepositBooking` (retrieves the session through the gateway, requires matching `appointment_id` and `payment_status !== "unpaid"`), and a release function for abandoned holds.
- Stripe access through a `createStripeClient(env)` gateway client added to `src/lib/stripe.server.ts`; existing `stripeFetch` callers untouched.
- Client: `getStripe()` from `VITE_PAYMENTS_CLIENT_TOKEN` (environment from the `pk_test_` / `pk_live_` prefix, never defaulting to live), `EmbeddedCheckoutProvider` + `EmbeddedCheckout` rendered in `LuxeAllureBookingFlow.tsx`; `booking.$slug.tsx` branches on `payment.provider === "platform_stripe"`.
- Webhook `api/public/payments/webhook.ts`: `checkout.session.completed` with `metadata.appointment_id` confirms the appointment idempotently and returns before the plan/welcome-email logic; `checkout.session.async_payment_succeeded` handled the same way.
- No tax automation on deposits, matching the current tenant deposit flow (in-person service, flat amount).
- Record the rule in `AGENTS.md`; the tenant-keys Stripe and Square paths stay as they are.

## Optional ideas
- Auto-release unpaid holds after Stripe's session expiry instead of only when the client backs out.
- Show the remaining balance due at the appointment on the confirmation screen.
