import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { downloadSurveyFile, openSurveyPdf, readSurvey, readSurveyFile, sendSurvey, uploadSurveyFile } from "@/lib/riordino-survey-api";

const api = vi.hoisted(() => ({ request: vi.fn(), requestBlob: vi.fn() }));
vi.mock("@/lib/api", () => api);

const headers = { Authorization: "Bearer t" };
const blob = new Blob(["x"]);

describe("riordino survey api", () => {
  const click = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => "blob:pdf");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(click);
    api.request.mockReset().mockResolvedValue({ id: 1 });
    api.requestBlob.mockReset().mockResolvedValue(blob);
    click.mockReset();
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  test("reads, writes and uploads with the session token", async () => {
    await readSurvey("t", "/s1");
    expect(api.request).toHaveBeenLastCalledWith("/api/riordino/surveys/s1", { headers });
    await sendSurvey("t", "PATCH", "/s1", { title: "A" });
    expect(api.request).toHaveBeenLastCalledWith("/api/riordino/surveys/s1", { method: "PATCH", headers, body: '{"title":"A"}' });
    await sendSurvey("t", "POST", "/s1/refresh");
    expect(api.request).toHaveBeenLastCalledWith("/api/riordino/surveys/s1/refresh", { method: "POST", headers, body: "{}" });
    await uploadSurveyFile("t", "/f", new File(["a"], "a.pdf"));
    expect((api.request.mock.lastCall![1].body as FormData).get("file")).toBeTruthy();
    await readSurveyFile("t", "/x.pdf");
    expect(api.requestBlob).toHaveBeenLastCalledWith("/api/riordino/surveys/x.pdf", { headers });
  });

  test("downloads a file with its name", async () => {
    await downloadSurveyFile("t", "/x.xlsx", "Indagine.xlsx");
    expect(click).toHaveBeenCalledOnce();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:pdf");
  });

  test("shows the PDF in the tab opened by the click", async () => {
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    await openSurveyPdf(() => Promise.resolve(blob), "a.pdf");
    expect(tab).toMatchObject({ opener: null, location: { href: "blob:pdf" } });
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
    await expect(openSurveyPdf(() => Promise.reject(new Error("no")), "a.pdf")).rejects.toThrow("no");
    expect(tab.close).toHaveBeenCalled();
  });

  test("a refused tab becomes a download and a failure is still reported", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    await openSurveyPdf(() => Promise.resolve(blob), "a.pdf");
    expect(click).toHaveBeenCalledOnce();
    await expect(openSurveyPdf(() => Promise.reject(new Error("no")), "a.pdf")).rejects.toThrow("no");
  });
});
