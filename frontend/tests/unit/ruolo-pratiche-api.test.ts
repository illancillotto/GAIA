import { afterEach, describe, expect, it, vi } from "vitest";

import { downloadDocumento, readPratiche, sendPratiche } from "@/lib/ruolo-pratiche-api";

const core = vi.hoisted(() => ({ request: vi.fn(), requestBlob: vi.fn() }));
vi.mock("@/lib/api", () => core);

afterEach(() => { vi.clearAllMocks(); vi.restoreAllMocks(); });

describe("pratiche api", () => {
  it("reads and sends with the bearer token", async () => {
    core.request.mockResolvedValue({});
    await readPratiche("tok", "/avvisi?subject_id=s1");
    expect(core.request).toHaveBeenCalledWith("/ruolo/pratiche/avvisi?subject_id=s1", { headers: { Authorization: "Bearer tok" } });
    await sendPratiche("tok", "POST", "/calcolo", { a: 1 });
    expect(core.request).toHaveBeenLastCalledWith("/ruolo/pratiche/calcolo", { method: "POST", headers: { Authorization: "Bearer tok" }, body: "{\"a\":1}" });
  });

  it("downloads a document through a temporary link", async () => {
    const blob = new Blob(["%PDF"]);
    core.requestBlob.mockResolvedValue(blob);
    const create = vi.fn(() => "blob:x");
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await downloadDocumento("tok", "p1", "istanza", "istanza.pdf");
    expect(core.requestBlob).toHaveBeenCalledWith("/ruolo/pratiche/p1/documenti/istanza", { headers: { Authorization: "Bearer tok" } });
    expect(create).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });
});
