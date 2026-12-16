# Repeating schedule blocks for your work hours

## What you get

- A new **Repeating blocks** card on the Availability page. You pick the weekdays, a start time and an end time, plus a label like "Work", then save. Those hours are closed to booking every week on those days.
- Your existing one-date blocks on the Calendar page keep working exactly as they do now, so you can still block a single day or a single afternoon.
- Appointments stay bookable in the windows before and after the block, up to the latest start time you chose.

## What I will set up on Luxe Allure Artistry

- A repeating block **Monday to Friday, 11:00 AM to 8:00 PM**, labelled "Work".
- Your weekly booking hours on Tuesday to Friday extended to **10:00 PM** so clients can actually book after your workday. Right now those days end at 6:00 PM or 7:00 PM, so without this extension the block would leave only morning appointments.
- Saturday stays as it is (8:00 AM to 5:00 PM) because your work block is weekdays only.
- Monday has no booking hours today, so the Monday part of the block has nothing to close. Say the word if you want Monday opened up.

## How it behaves

- A block only removes time from hours you already offer. It never adds booking hours.
- A slot is hidden when it overlaps the block at all, including a slot that starts before 11:00 AM and runs into it.
- The block applies to the whole business, so every provider on the account is covered.
- The same rule is checked again when a booking is submitted, so an open tab cannot book into a work block.

## Technical details

- New table `public.workspace_recurring_blocks` with workspace, weekday, start time, end time, label and an active flag. Grants and row-level security mirror the existing `schedule_exceptions` rules so any workspace member can manage their own blocks and nobody outside the business can see them.
- New pure helper `src/lib/schedule-blocks.ts` holding the overlap math, used by both slot generation and booking validation.
- `getBookingSlots` in `src/lib/booking.functions.ts` merges the week's recurring blocks into the blocked ranges it already builds from one-date blocks.
- `prepareAndInsertAppointment` runs the same check before inserting an appointment.
- Availability page gains the repeating-blocks card (weekday toggles, start/end inputs, label, add and remove) using the existing browser client, so RLS applies.
- Calendar page shows a short list of the repeating blocks so you can see why a window is closed.
- New test file `src/lib/schedule-blocks.test.ts` covering: a slot fully inside a block is rejected, a slot ending exactly at the block start is allowed, an inactive block is ignored, and a one-date block still works alongside a recurring one.
- Verification with a browser check on the Luxe Allure booking page: no slots between 11:00 AM and 8:00 PM on a weekday, slots available before 11:00 AM and from 8:00 PM to 10:00 PM, and another tenant's booking page unchanged.
