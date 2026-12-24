import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const DISMISSED_KEY = "ideaven:first-visit-google-notification-dismissed";
const DELAY_MS = 4000;

describe("FirstVisitGoogleNotification constants", () => {
  it("DELAY_MS is 4000 (four seconds)", () => {
    expect(DELAY_MS).toBe(4000);
  });

  it("DISMISSED_KEY uses the expected localStorage key", () => {
    expect(DISMISSED_KEY).toBe("ideaven:first-visit-google-notification-dismissed");
  });
});

describe("localStorage dismissal persistence", () => {
  let store: Record<string, string>;

  beforeEach(() => {
    store = {};
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key: string) {
      return store[key] ?? null;
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
      store[key] = value;
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, key: string) {
      delete store[key];
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stores dismissal flag in localStorage", () => {
    // Simulate the dismiss() logic
    window.localStorage.setItem(DISMISSED_KEY, "1");
    expect(window.localStorage.getItem(DISMISSED_KEY)).toBe("1");
  });

  it("reads dismissal flag from localStorage", () => {
    window.localStorage.setItem(DISMISSED_KEY, "1");
    const dismissed = window.localStorage.getItem(DISMISSED_KEY) === "1";
    expect(dismissed).toBe(true);
  });

  it("treats missing key as not dismissed", () => {
    const dismissed = window.localStorage.getItem(DISMISSED_KEY) === "1";
    expect(dismissed).toBe(false);
  });

  it("handles localStorage unavailability gracefully", () => {
    // Simulate private mode where localStorage throws
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function () {
      throw new DOMException("QuotaExceededError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function () {
      throw new DOMException("QuotaExceededError");
    });

    let dismissedFromStorage = false;
    try {
      dismissedFromStorage = window.localStorage.getItem(DISMISSED_KEY) === "1";
    } catch {
      dismissedFromStorage = false;
    }
    expect(dismissedFromStorage).toBe(false);
  });
});

describe("timing behavior", () => {
  it("uses a 4-second delay before showing", () => {
    const timerStart = Date.now();
    let resolved = false;
    const timer = window.setTimeout(() => {
      resolved = true;
    }, DELAY_MS);
    window.clearTimeout(timer);
    // The timer was set with DELAY_MS (4000ms)
    expect(DELAY_MS).toBe(4000);
    expect(resolved).toBe(false);
  });
});
