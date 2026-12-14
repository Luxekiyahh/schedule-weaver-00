# Luxe Allure model photo gallery

## Design
- Use both uploaded portraits as a new “The Luxe Allure look” gallery below the business introduction and above the booking steps.
- Show the front-facing portrait first, followed by the angled portrait. These are two views of the same makeup look; do not label them as different models or assign service names without confirmation.
- Present two elegant portrait cards side by side on desktop and stacked on phones, matching the existing nude, champagne, and gold styling.
- Keep faces and makeup clearly visible with consistent portrait proportions and careful framing. Do not retouch the model, recolor the photos, or replace the existing logo.

## Scope
- Add the photos to the shared Luxe Allure booking experience so they appear at both /luxeallureartistry and /booking/luxeallureartistry.
- Leave service prices, the $50 travel fee, locations, availability, and booking behavior unchanged. Leave other tenants unchanged.
- This adds the supplied photos to the page, not a new photo-management feature.

## Technical details
- Upload the two supplied images to Lovable Assets and reference their generated asset pointers.
- Reserve image space to prevent page movement during loading, use appropriate loading priority, and add descriptive alternative text for each view.
- Keep the gallery within the Luxe Allure presentation, without changes to stored business settings or appointment data.

## Verification
- Check both booking links on desktop and phone-sized screens: both photos load, faces are not clipped, and the layout does not overflow.
- Verify the service selection and location controls remain usable, including the displayed $50 travel fee.
- Confirm the app checks pass before completion.
