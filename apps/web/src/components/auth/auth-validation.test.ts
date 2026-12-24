import { describe, expect, it } from "vitest";
import { validateRegisterForm } from "@/components/auth/register-form";

function base(overrides: Partial<Parameters<typeof validateRegisterForm>[0]> = {}) {
  return {
    email: "ada@example.com",
    username: "ada",
    password: "correct horse",
    confirmPassword: "correct horse",
    displayName: "",
    phone: "",
    ...overrides,
  };
}

describe("validateRegisterForm", () => {
  it("accepts a valid legacy registration without a phone", () => {
    expect(validateRegisterForm(base())).toEqual({});
  });

  it("accepts an optional E.164 phone number", () => {
    expect(validateRegisterForm(base({ phone: "+6281234567890" }))).toEqual({});
  });

  it("rejects malformed phone numbers without requiring one", () => {
    const errors = validateRegisterForm(base({ phone: "08123456789" }));
    expect(errors.phone).toBeTruthy();
    expect(validateRegisterForm(base({ phone: "" }))).toEqual({});
  });

  it("keeps existing email, username, and password rules", () => {
    expect(validateRegisterForm(base({ email: "bad" })).email).toBeTruthy();
    expect(validateRegisterForm(base({ username: "ab" })).username).toBeTruthy();
    expect(validateRegisterForm(base({ password: "short", confirmPassword: "short" })).password).toBeTruthy();
    expect(validateRegisterForm(base({ confirmPassword: "different" })).confirmPassword).toBeTruthy();
  });
});
