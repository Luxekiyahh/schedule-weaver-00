# Transparent Luxe Allure logo background

## Change
Remove the solid black area behind the Luxe Allure Artistry logo so it blends into the booking page’s existing nude/champagne background. The current page explicitly gives the logo area a black background and a faint white border.

Keep the gold logo, lettering details, proportions, centered placement, photos, and vertical layout unchanged. Remove the decorative white border with the black background.

## Implementation
- Verify the current logo PNG’s transparency before editing the image.
- Remove the black background and decorative border from the shared Luxe booking presentation.
- If the PNG itself contains an opaque background, remove only that background, preserving all gold lettering and fine details, and save it as a new immutable asset.
- Apply the same presentation to `/luxeallureartistry` and `/booking/luxeallureartistry`; leave all other tenants unchanged.

## Checks
Check both booking links on desktop and phone sizes. Confirm there is no black rectangle, the logo’s lettering remains intact and readable, and the photo gallery still displays correctly. Prices, the $50 travel fee, locations, and booking behavior must remain unchanged.
