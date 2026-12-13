import { afterEach, describe, expect, test, vi } from "vitest";

import {
  clearStoredAccessToken,
  getClientDeviceLabel,
  getStoredAccessToken,
  getStoredClientDeviceId,
  resolvePostLoginPath,
  setStoredAccessToken,
} from "@/lib/auth";

const ACCESS_TOKEN_KEY = "gaia.access_token";

describe("auth token storage", () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  test("stores and reads access tokens", () => {
    setStoredAccessToken("token-123");
    expect(getStoredAccessToken()).toBe("token-123");
  });

  test("clears stored access tokens", () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, "token-123");
    clearStoredAccessToken();
    expect(getStoredAccessToken()).toBeNull();
  });

  test("no-ops when window is unavailable", async () => {
    vi.resetModules();
    vi.stubGlobal("window", undefined);

    const module = await import("@/lib/auth");

    expect(module.getStoredAccessToken()).toBeNull();
    expect(() => module.setStoredAccessToken("token-123")).not.toThrow();
    expect(() => module.clearStoredAccessToken()).not.toThrow();
  });

  test.each([
    [null, "/"],
    ["", "/"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/login?reason=session_expired", "/"],
    ["/catasto/colture?anno=2026", "/catasto/colture?anno=2026"],
  ])("resolvePostLoginPath(%s) -> %s", (next, expected) => {
    expect(resolvePostLoginPath(next)).toBe(expected);
  });

  test("creates the client device id once with randomUUID and reuses it", () => {
    const randomUUID = vi.spyOn(window.crypto, "randomUUID").mockReturnValue("11111111-2222-3333-4444-555555555555");
    expect(getStoredClientDeviceId()).toBe("11111111-2222-3333-4444-555555555555");
    expect(getStoredClientDeviceId()).toBe("11111111-2222-3333-4444-555555555555");
    expect(randomUUID).toHaveBeenCalledTimes(1);
    randomUUID.mockRestore();
  });

  test("falls back to a generated device id without crypto.randomUUID", () => {
    vi.stubGlobal("crypto", {});
    expect(getStoredClientDeviceId()).toMatch(/^gaia-[0-9a-z]+-[0-9a-z]*$/);
  });

  test("describes the client device with platform and language fallbacks", () => {
    const platform = vi.spyOn(window.navigator, "platform", "get").mockReturnValue("Linux x86_64");
    const language = vi.spyOn(window.navigator, "language", "get").mockReturnValue("it-IT");
    expect(getClientDeviceLabel()).toBe("Linux x86_64 · it-IT");
    platform.mockReturnValue("");
    language.mockReturnValue("");
    expect(getClientDeviceLabel()).toBe("dispositivo · lingua n/d");
    platform.mockRestore();
    language.mockRestore();
  });

  test("device helpers return null outside the browser", async () => {
    vi.resetModules();
    vi.stubGlobal("window", undefined);
    const auth = await import("@/lib/auth");
    expect(auth.getStoredClientDeviceId()).toBeNull();
    expect(auth.getClientDeviceLabel()).toBeNull();
  });
});
