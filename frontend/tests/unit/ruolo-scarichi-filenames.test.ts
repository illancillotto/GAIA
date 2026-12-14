import { describe, expect, it } from "vitest";

import { fileComponent, holderName, noticePdfName, noticeZipName } from "@/components/ruolo/scarichi/filenames";

// The server names the files with the same rule: backend/tests/communications/test_scarichi_downloads.py (HOLDERS).
const HOLDERS: Record<string, string> = {
  "THARROS AGRICOLA S.R.L.": "THARROS_AGRICOLA_S_R_L",
  "So.ge.a.or. srl": "So_ge_a_or_srl",
  "Società Àgricola": "Societa_Agricola",
  "Consorzio «Lungo» di bonifica dell'Oristanese e dintorni": "Consorzio_Lungo_di_bonifica_dell_Oristan",
  "": "",
};

describe("Scarichi file names", () => {
  it("turns payer names into safe ASCII cut to forty characters, as the server", () => {
    for (const [name, expected] of Object.entries(HOLDERS)) expect(holderName(name)).toBe(expected);
    expect(holderName(null)).toBe("");
    expect(holderName(`${"A".repeat(39)} B`)).toBe("A".repeat(39));
    expect(fileComponent(undefined)).toBe("");
    expect(fileComponent("12/2026")).toBe("12_2026");
  });

  it("names the PDF and the ZIP of a notice with tax code and name", () => {
    const notice = { tax_code: "01108440957", name: "THARROS AGRICOLA S.R.L.", notice_number: null };
    expect(noticePdfName(notice)).toBe("scarichi_01108440957_THARROS_AGRICOLA_S_R_L.pdf");
    expect(noticeZipName(notice)).toBe("avviso_BOZZA_01108440957_THARROS_AGRICOLA_S_R_L.zip");
    expect(noticeZipName({ ...notice, notice_number: "12/2026", name: "«»" })).toBe("avviso_12_2026_01108440957.zip");
  });

  it("adds the recipient code to the files of a recipient copy, as the server", () => {
    const copy = { tax_code: "RSSMRA80A01H501U", name: "Rossi Mario", notice_number: "7/2026", copy_of_id: "n0", recipient_tax_code: "VRDLGU70A01G113X" };
    expect(noticePdfName(copy)).toBe("scarichi_RSSMRA80A01H501U_Rossi_Mario_VRDLGU70A01G113X.pdf");
    expect(noticeZipName(copy)).toBe("avviso_7_2026_RSSMRA80A01H501U_Rossi_Mario_VRDLGU70A01G113X.zip");
    expect(noticeZipName({ ...copy, copy_of_id: null })).toBe("avviso_7_2026_RSSMRA80A01H501U_Rossi_Mario.zip");
  });
});
