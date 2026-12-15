# Luxe Allure booking dashboard button

## What changes
Add a clearly labeled **Luxe Allure Dashboard** button to your master admin navigation, visible throughout the admin area. It opens your existing business dashboard, where you can see appointments and open the calendar, services, availability, notifications, and payment settings.

Add a **Back to Master Admin** button on your business dashboard so you can return without signing out or switching accounts.

## Confirmed current state
- The master admin navigation currently has Overview, Tenants, System health, and Subdomains, but no business-dashboard button.
- Your account has one active workspace membership: owner of Luxe Allure Artistry.
- The existing `/dashboard/home` and `/dashboard/calendar` pages select the signed-in user's active workspace. Your membership therefore selects Luxe Allure.
- Your master account already has a billing bypass in the dashboard layout. This change keeps that bypass and your master admin access intact.

## Implementation
1. Extend the existing authenticated admin check to return whether the signed-in master admin owns an active, storefront-enabled Luxe Allure workspace. Do not expose other businesses or rely on the button for authorization.
2. Show **Luxe Allure Dashboard** in the shared admin navigation only for that eligible owner. Link to `/dashboard/home`, not the public booking page and not impersonation.
3. Show **Back to Master Admin** on the business dashboard for signed-in platform admins, linking to `/admin`.
4. Keep the existing appointments, payment settings, booking site, and sign-in behavior unchanged. No schema or business-data changes are needed.
5. Add a small eligibility test, then check the signed-in admin navigation, dashboard, calendar, return link, and phone layout. Verify an ordinary tenant does not see the master-admin controls.

## Technical details
- Update `isPlatformAdmin` in `src/lib/platform-admin.functions.ts` with an owner-scoped workspace lookup after the existing server-side admin check.
- Use the result in `src/components/admin/AdminGate.tsx` for the shared admin navigation and in `src/routes/dashboard.home.tsx` for the return control.
- Preserve the existing session, membership permissions, and dashboard billing bypass. Do not generate impersonation sessions or change the login landing page.
