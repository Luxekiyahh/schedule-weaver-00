import { describe, expect, it } from "vitest";
import { canOpenLuxeDashboard } from "./admin-dashboard-access";
const owner = { isPlatformAdmin: true, userId: "owner", ownerId: "owner", slug: "luxeallureartistry", storefrontEnabled: true, activeOwnerMembership: true };
describe("Luxe dashboard navigation", () => {
  it("offers the dashboard only to its active master-admin owner", () => {
    expect(canOpenLuxeDashboard(owner)).toBe(true);
    expect(canOpenLuxeDashboard({ ...owner, isPlatformAdmin: false })).toBe(false);
    expect(canOpenLuxeDashboard({ ...owner, ownerId: "other" })).toBe(false);
    expect(canOpenLuxeDashboard({ ...owner, slug: "other-business" })).toBe(false);
    expect(canOpenLuxeDashboard({ ...owner, storefrontEnabled: false })).toBe(false);
    expect(canOpenLuxeDashboard({ ...owner, activeOwnerMembership: false })).toBe(false);
  });
});
