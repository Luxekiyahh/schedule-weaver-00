# Monitoring fixes
# Login access
- [x] Fix direct admin/dashboard entry and refresh without weakening server permissions; tenant details now render under an outlet layout.
- [x] Verify all admin and dashboard entry pages, owner navigation, phone refresh, signed-out protection, and seven login/eligibility tests.

- [x] Add Lakeland, FL 33813 with shared Kissimmee availability and location-aware confirmations; regression tests and booking selection/summary check pass with identical slots at both studios.
- [x] Persist the timezone displayed during onboarding; regression tests pass.
- [x] Verify Luxe Allure studio location; saved address already correct, report resolved as false positive.
- [x] Preserve timezone on business contact saves; regression tests and signed-in page check pass.
- [x] Verify app; required security update attempted and reverted due to incompatible router exports.
# Luxe Allure logo and travel fee
- [x] Logo change withdrawn by the user; keep the current logo unchanged.
- [x] Enforce the automatic $50 travel fee in booking and payment flows and all appointment price readers.
- [x] Run pricing regression tests, browser checks, and code review; reject multiline travel addresses to protect saved totals.

# Luxe Allure model photos
- [x] Add the two original portraits in a gallery above the booking steps, preserving the logo and booking rules.
- [x] Verify both booking links and desktop/mobile photo layout and controls; both original photos load and travel/studio totals remain correct.

# Luxe Allure Stripe checkout
- [x] Add operator-only platform Stripe deposit option and connect Luxe Allure to it, keeping its fixed deposit.
- [x] Add embedded card checkout, immutable session verification, expiry/cancellation, and paid confirmation notifications.
- [x] Add deposit rule tests.
- [x] Verify test checkout, both booking links, phone view, and other tenants. A $25 test payment confirmed successfully; card form and cancellation passed desktop and phone checks.
- [x] Complete independent review and final checks. Review found no issues in its incremental scope; all 36 rule tests passed.

# Luxe Allure dashboard navigation
- [x] Add owner-scoped Luxe Allure Dashboard button and Back to Master Admin link.
- [x] Verify eligibility tests and signed-in navigation on desktop and phone. The owner opened the business dashboard, calendar, and returned to master admin; tests reject ordinary tenants and non-owners.

# Luxe Allure live link
- [x] Verify the live public address and phone service selection at https://procschedule.com/luxeallureartistry; both passed, no public routing change needed.
- [ ] Diagnose the user's public booking error once their requested screenshot arrives; the reported failure did not reproduce.

# Repeating schedule blocks
- [x] Add weekly repeating blocks alongside the existing one-date calendar blocks, with shared overlap math used by slot generation and booking validation.
- [x] Set Luxe Allure's work schedule to Monday to Friday 11:00-20:00 and extend weekday booking hours to 22:00 so evenings stay bookable.
- [x] Run rule tests and browser checks; 60 tests pass, a weekday offers only 09:00 and 20:00 openings, Saturday is unchanged, and the Availability page and calendar dialog show the block.

# Christmas special hours
- [x] Add special one-date hours that replace a day's weekly hours and pause repeating blocks for that date, with tests.
- [x] Open Luxe Allure Artistry 8:00-20:00 on 2026-12-24 and 2026-12-25.
- [x] Verify the booking page offers the full 8:00-20:00 window on both dates and the Availability page and calendar dialog list them; a normal weekday still offers only 09:00 and 20:00.
