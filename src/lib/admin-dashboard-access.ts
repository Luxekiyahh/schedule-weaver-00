import { isLuxeSlug } from "./luxe-booking-locations";

/** Navigation eligibility, never a replacement for dashboard authorization. */
export function canOpenLuxeDashboard(input: {
  isPlatformAdmin: boolean;
  userId: string;
  ownerId: string | null;
  slug: string | null;
  storefrontEnabled: boolean;
  activeOwnerMembership: boolean;
}): boolean {
  return input.isPlatformAdmin && Boolean(input.userId) && input.ownerId === input.userId &&
    isLuxeSlug(input.slug) && input.storefrontEnabled && input.activeOwnerMembership;
}
