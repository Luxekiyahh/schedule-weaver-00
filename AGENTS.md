# Project rules
- Resolve onboarding's displayed and submitted booking timezone through `booking-settings.ts` so accepting a default persists the same clock clients see.
- Business contact updates must not write scheduling settings; booking timezone changes belong to onboarding or the dedicated Availability control to prevent silent shifts.
- Luxe studio choices live in the shared location module, use the same workspace slot engine, and persist the selected location in appointment notes so all notification channels resolve the booked city rather than the workspace address.
- Calculate Luxe location charges server-side from a validated location and verified workspace; persist the total in reserved appointment-note lines and read that snapshot in payments, notifications, and appointment views so future pricing changes never reprice existing bookings.
- Keep Luxe portfolio photos in the shared Luxe booking presentation and reference immutable asset pointers, so both booking URLs show the same gallery without modifying tenant settings.
- Platform Stripe booking deposits are restricted to an admin-owned, enabled storefront and use an immutable private checkout record to match session, environment, currency, and amount before confirming; free booking must never bypass this deposit.
- Platform deposit sessions have a shorter lifetime than pending booking holds; expiry and explicit cancellation release only unpaid pending holds to prevent selling a slot twice.

- Master-admin business navigation uses verified admin status plus active ownership of the enabled Luxe storefront; it opens the existing dashboard without impersonating or changing the session.
- Existing dashboard and admin route guards must run client-side because Cloud Auth sessions live in browser storage; privileged server functions still verify the bearer and permissions.
- Login landing checks use the authenticated admin RPC and surface lookup failures rather than misrouting users into onboarding.
- The admin tenant list lives in the index child of an outlet layout, so tenant-detail URLs render their own screen under the same browser-session guard.
- Closed booking windows come from one shared overlap module: weekly repeating blocks and one-date blocks are merged before slot generation and again before an appointment is inserted, and the slot grid resumes at a block's end so hours after a block stay bookable.
- Special one-date hours replace that day's weekly booking hours and stand the weekly repeating blocks down for that date, so an owner opening a holiday cannot have it silently closed by a work schedule; one-date blocks still close time inside them and the same rule is re-checked before an appointment is inserted.
