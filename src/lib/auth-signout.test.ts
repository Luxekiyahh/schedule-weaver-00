import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), maybeSingle: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc, from: mocks.from } }));
import { resolveHomePathForUser } from "./auth-signout";

beforeEach(() => {
  vi.clearAllMocks();
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: mocks.maybeSingle };
  mocks.from.mockReturnValue(query);
  mocks.rpc.mockResolvedValue({ data: false, error: null });
});

describe("login dashboard landing", () => {
  it("sends a verified master admin to the admin dashboard", async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    expect(await resolveHomePathForUser("owner")).toBe("/admin");
    expect(mocks.rpc).toHaveBeenCalledWith("is_platform_admin");
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("does not treat an admin lookup failure as a new tenant", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    await expect(resolveHomePathForUser("owner")).rejects.toThrow("dashboard access");
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("keeps ordinary business owners on their business dashboard", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { role: "owner" }, error: null });
    expect(await resolveHomePathForUser("tenant")).toBe("/dashboard/home");
  });
  it("does not treat a membership lookup failure as onboarding", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    await expect(resolveHomePathForUser("tenant")).rejects.toThrow("business access");
  });
  it("keeps client accounts outside the business dashboard", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: { role: "client" }, error: null });
    expect(await resolveHomePathForUser("client")).toBe("/");
  });
  it("onboards only an account with no active membership", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await resolveHomePathForUser("new-user")).toBe("/onboarding");
  });
});