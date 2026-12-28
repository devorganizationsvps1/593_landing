import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INSIGHTS_STAFF_EMAILS, insightsOpenToBrands, insightsOpenToStaff } from "./access";

beforeEach(() => vi.stubEnv("NODE_ENV", "production"));
afterEach(() => vi.unstubAllEnvs());

describe("insightsOpenToStaff (canlı)", () => {
  it("opens to admins and the listed team members", () => {
    expect(insightsOpenToStaff({ email: "x@y.com", role: "admin" })).toBe(true);
    for (const email of INSIGHTS_STAFF_EMAILS) expect(insightsOpenToStaff({ email, role: "team" })).toBe(true);
    expect(insightsOpenToStaff({ email: " Sevde@593emarketing.com ", role: "team" })).toBe(true);
  });

  it("stays closed to everyone else", () => {
    const email = INSIGHTS_STAFF_EMAILS[0];
    expect(insightsOpenToStaff(null)).toBe(false);
    expect(insightsOpenToStaff({ email: "kaan@593emarketing.com", role: "team" })).toBe(false);
    expect(insightsOpenToStaff({ email: null, role: "team" })).toBe(false);
    expect(insightsOpenToStaff({ email, role: "client" })).toBe(false);
    expect(insightsOpenToStaff({ email, role: "team", viewOnly: true })).toBe(false);
    expect(insightsOpenToBrands()).toBe(false);
  });
});
