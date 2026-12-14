# Luxe Allure logo and travel pricing

## 1. Restore the correct letter
- Correct the detailing in the capital script **L** in “Luxe”, not the “x”.
- Compare a close-up of the current transparent gold logo with both original uploads to identify the missing flourish or stroke.
- Restore that detail while preserving the original lettering, gold finish, proportions, and transparent background. Update the booking page logo and its matching browser icon.
- Check a close-up of the L and the full logo on desktop and phone-sized screens. If the supplied artwork does not clearly show the missing detail, ask for a marked screenshot before reconstructing it.

## 2. Apply the automatic $50 travel fee
- Label “I travel to you” with a clear **+$50 travel fee** before selection.
- Add $50 automatically when travel is selected. Remove it when switching to either Kissimmee or Lakeland studio.
- Show service price, travel fee, and total in the appointment summary. Keep the travel address required.
- Preserve the selected location and the $50 fee in the saved appointment details so the business can see what was booked.
- Keep the existing deposit policy unchanged: the travel fee increases the appointment total, not a fixed deposit. Full-payment or percentage-based checkout uses the updated total.
- Limit this change to Luxe Allure Artistry; leave other tenants and shared availability unchanged.

## Technical details
- The current Luxe summary displays the service price only. The booking submission carries location in notes, while the shared booking calculator totals service price plus submitted add-ons.
- Introduce a validated, structured Luxe location selection in booking input. Calculate the travel fee on the server from the verified workspace and location, not from a client-supplied fee.
- Use a shared pricing helper for the displayed and submitted totals, and apply it across direct booking, Stripe, and Square booking paths.
- Preserve existing city/address resolution in notifications. Store the travel fee as a server-generated appointment charge description without duplicating it as a submitted add-on.

## Verification
- Regression tests: travel adds exactly $50; both studio choices add $0; switching locations removes or restores the fee without duplication; non-Luxe bookings remain unchanged.
- Verify the saved appointment charge description and checkout calculations, including unchanged fixed deposits.
- Browser checks: select each location, verify the fee label and total, and inspect the repaired L on desktop and mobile.
- Confirm the app checks pass before completion. Do not create real payments or send test notifications without permission.
