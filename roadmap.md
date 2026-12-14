# Monitoring fixes
- [x] Add Lakeland, FL 33813 with shared Kissimmee availability and location-aware confirmations; regression tests and booking selection/summary check pass with identical slots at both studios.
- [x] Persist the timezone displayed during onboarding; regression tests pass.
- [x] Verify Luxe Allure studio location; saved address already correct, report resolved as false positive.
- [x] Preserve timezone on business contact saves; regression tests and signed-in page check pass.
- [x] Verify app; required security update attempted and reverted due to incompatible router exports.
# Luxe Allure logo and travel fee
- [x] Logo change withdrawn by the user; keep the current logo unchanged.
- [x] Enforce the automatic $50 travel fee in booking and payment flows and all appointment price readers.
- [x] Run pricing regression tests, browser checks, and code review; reject multiline travel addresses to protect saved totals.
