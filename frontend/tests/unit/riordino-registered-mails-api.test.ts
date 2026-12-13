import { afterEach, describe, expect, test, vi } from "vitest";

import {
  applyRiordinoTaxCodeLinks,
  getRiordinoRegisteredMailSummary,
  linkRiordinoRegisteredMail,
  listRiordinoRegisteredMails,
  previewRiordinoTaxCodeLinks,
  searchRiordinoRegistrySubjects,
  unlinkRiordinoRegisteredMail,
} from "@/lib/riordino-api";

describe("Riordino registered mails API", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("calls search, link and tax-code endpoints", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } })),
    );
    vi.stubGlobal("fetch", fetchMock);

    await listRiordinoRegisteredMails("token", { q: "rossi", sent_on: "2024-08-05", link_status: "unlinked", page: 2, page_size: 10 });
    await listRiordinoRegisteredMails("token");
    await getRiordinoRegisteredMailSummary("token");
    await searchRiordinoRegistrySubjects("token", "RSSMRA");
    await linkRiordinoRegisteredMail("token", "mail-1", "subject-1");
    await unlinkRiordinoRegisteredMail("token", "mail-1");
    await previewRiordinoTaxCodeLinks("token");
    await applyRiordinoTaxCodeLinks("token");

    const calls = fetchMock.mock.calls.map(([url, init]) => [String(url).replace(/^.*\/api\/riordino/, ""), init?.method ?? "GET"]);
    expect(calls).toEqual([
      ["/registered-mails?q=rossi&sent_on=2024-08-05&link_status=unlinked&page=2&page_size=10", "GET"],
      ["/registered-mails?page=1&page_size=50", "GET"],
      ["/registered-mails/summary", "GET"],
      ["/registered-mails/subjects?q=RSSMRA", "GET"],
      ["/registered-mails/mail-1/link", "PUT"],
      ["/registered-mails/mail-1/link", "DELETE"],
      ["/registered-mails/tax-code-links/preview", "GET"],
      ["/registered-mails/tax-code-links", "POST"],
    ]);
    expect(fetchMock.mock.calls[4][1].body).toBe(JSON.stringify({ subject_id: "subject-1" }));
  });
});
