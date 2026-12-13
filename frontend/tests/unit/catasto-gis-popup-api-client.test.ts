import { afterEach, expect, test, vi } from "vitest";

import { catastoGisGetPopupTitolare } from "@/lib/api/catasto-gis-popup";

afterEach(() => vi.unstubAllGlobals());

test("the parcel owner has its own authenticated request", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response("null", { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
  expect(await catastoGisGetPopupTitolare("token", "p1")).toBeNull();
  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toMatch(/\/catasto\/gis\/particella\/p1\/titolare$/);
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token");
});
