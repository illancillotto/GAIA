import { beforeEach, expect, it, vi } from "vitest";

import { downloadScarichi, previewScarichi, previewScarichiBody, readScarichi, readScarichiPdf, sendScarichi, uploadScarichi, uploadScarichiForm } from "@/lib/ruolo-scarichi-api";

const core = vi.hoisted(() => ({ request: vi.fn(), requestBlob: vi.fn() }));
vi.mock("@/lib/api", () => core);
const headers = { Authorization: "Bearer t" };

beforeEach(() => vi.clearAllMocks());

it("sends authenticated requests", async () => {
  await readScarichi("t", "/years");
  expect(core.request).toHaveBeenCalledWith("/ruolo/scarichi/years", { headers });
  await sendScarichi("t", "POST", "/runs");
  expect(core.request).toHaveBeenCalledWith("/ruolo/scarichi/runs", { method: "POST", headers, body: "{}" });
  await uploadScarichi("t", "/years/2024/imports", new File(["x"], "a.xlsx"));
  expect(core.request.mock.calls[2][0]).toBe("/ruolo/scarichi/years/2024/imports");
  expect(core.request.mock.calls[2][1].body.get("file").name).toBe("a.xlsx");
  await uploadScarichi("t", "/requested/confirm", new File(["x"], "a.csv"), { sha256: "abc" });
  expect(core.request.mock.calls[3][1].body.get("sha256")).toBe("abc");
  await uploadScarichiForm("t", "/years/2024/attachments", { files: new File(["x"], "b.pdf") });
  expect(core.request.mock.calls[4][1].body.get("files").name).toBe("b.pdf");
  await sendScarichi("t", "DELETE", "/attachments/1");
  expect(core.request).toHaveBeenCalledWith("/ruolo/scarichi/attachments/1", { method: "DELETE", headers, body: "{}" });
});

it("downloads files and archives", async () => {
  URL.createObjectURL = vi.fn(() => "blob:x");
  URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
  core.requestBlob.mockResolvedValue(new Blob());
  await downloadScarichi("t", "/runs/1/export.csv", "a.csv");
  expect(core.requestBlob).toHaveBeenCalledWith("/ruolo/scarichi/runs/1/export.csv", { headers });
  await downloadScarichi("t", "/notices/archive", "a.zip", ["n1"]);
  expect(core.requestBlob.mock.calls[1][1]).toMatchObject({ method: "POST", body: '{"ids":["n1"]}' });
  expect(click).toHaveBeenCalledTimes(2);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:x");
});

it("opens a PDF preview in a new tab and releases it later", async () => {
  vi.useFakeTimers();
  URL.createObjectURL = vi.fn(() => "blob:p");
  URL.revokeObjectURL = vi.fn();
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  core.requestBlob.mockResolvedValue(new Blob());
  await previewScarichi("t", "/attachments/1/pdf");
  expect(core.requestBlob).toHaveBeenCalledWith("/ruolo/scarichi/attachments/1/pdf", { headers });
  expect(open).toHaveBeenCalledWith("blob:p", "_blank", "noopener");
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  vi.advanceTimersByTime(60_000);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:p");
  await previewScarichiBody("t", "/wizard/preview", { years: [2024] });
  expect(core.requestBlob).toHaveBeenLastCalledWith("/ruolo/scarichi/wizard/preview", {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ years: [2024] }),
  });
  vi.advanceTimersByTime(60_000);
  expect(open).toHaveBeenCalledTimes(2);
  vi.useRealTimers();
});

it("reads a PDF to show inside the page", async () => {
  const blob = new Blob();
  core.requestBlob.mockResolvedValue(blob);
  expect(await readScarichiPdf("t", "/notices/1/pdf")).toBe(blob);
  expect(core.requestBlob).toHaveBeenCalledWith("/ruolo/scarichi/notices/1/pdf", { headers });
});
