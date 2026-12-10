import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadCreaAvvisoDocument, readCreaAvviso, sendCreaAvviso } from "@/lib/ruolo-crea-avviso-api";

const core = vi.hoisted(() => ({ request: vi.fn(), requestBlob: vi.fn() }));
vi.mock("@/lib/api", () => core);

afterEach(() => { vi.clearAllMocks(); vi.restoreAllMocks(); });

describe("crea avviso api", () => {
  it("reads and sends with the bearer token", async () => {
    core.request.mockResolvedValue({ ok: true });
    await readCreaAvviso("tok", "/aliquote");
    expect(core.request).toHaveBeenCalledWith("/ruolo/crea-avviso/aliquote", { headers: { Authorization: "Bearer tok" } });
    await sendCreaAvviso("tok", "POST", "/bozze", { a: 1 });
    expect(core.request).toHaveBeenLastCalledWith("/ruolo/crea-avviso/bozze", { method: "POST", headers: { Authorization: "Bearer tok" }, body: "{\"a\":1}" });
    await sendCreaAvviso("tok", "DELETE", "/bozze/1");
    expect(core.request).toHaveBeenLastCalledWith("/ruolo/crea-avviso/bozze/1", { method: "DELETE", headers: { Authorization: "Bearer tok" }, body: undefined });
  });

  it("downloads the document through a temporary link", async () => {
    const blob = new Blob(["%PDF"]);
    core.requestBlob.mockResolvedValue(blob);
    const create = vi.fn(() => "blob:x");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await downloadCreaAvvisoDocument("tok", "d1", "avviso.pdf");
    expect(core.requestBlob).toHaveBeenCalledWith("/ruolo/crea-avviso/bozze/d1/documento", { headers: { Authorization: "Bearer tok" } });
    expect(create).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });
});
