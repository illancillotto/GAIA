import { vi } from "vitest";

import type { SurveyContactDetail, SurveyContactRow, SurveyDetail, SurveyParcel } from "@/types/riordino-survey";
import type { PosteDispatchItem, PosteDispatchLotDetail } from "@/types/ruolo-poste-dispatch";

/** Invented people only: the repository is public. */
export function person(overrides: Partial<SurveyContactRow> = {}): SurveyContactRow {
  return {
    id: "c1", tax_code: "XXXYYY60A01H501A", kind: "PF", display_name: "ESEMPIO ANNA", last_name: "ESEMPIO", first_name: "ANNA",
    birth_date: "1960-01-01", birth_place: "Uras", address: "Via Esempio 1", city: "Uras", cap: "09099", province: "OR", phone: null, email: null,
    deceased: false, source: "catasto", selected_for_letter: true, notes: null, parcels_count: 2, in_letter_area: true, address_complete: true,
    letter_status: null, declaration_status: "none", ...overrides,
  };
}

export function parcel(overrides: Partial<SurveyParcel> = {}): SurveyParcel {
  return { id: "p1", comune: "Uras", sezione: "A", foglio: "9", particella: "120", sub: "1", maglia: "100", lotto: "3", riordino_code: "23/0000", area_sqm: 5400, in_letter_area: true, ...overrides };
}

export function personDetail(overrides: Partial<SurveyContactDetail> = {}): SurveyContactDetail {
  return { ...person(), parcels: [parcel(), parcel({ id: "p2", sezione: null, sub: null, maglia: null, lotto: null, riordino_code: null, area_sqm: null, in_letter_area: false })], declaration: null, ...overrides };
}

export function survey(overrides: Partial<SurveyDetail> = {}): SurveyDetail {
  return {
    id: "s1", title: "Indagine 28", district_code: "28", district_name: "Prova", contacts_total: 3, selected_total: 2, incomplete_total: 1,
    letters_sent: 0, declarations_total: 1, declarations_signed: 1, created_at: "2026-12-18T09:00:00Z",
    letter_area: [{ comune: "Uras", fogli: ["8", "9"] }],
    letter_config: {
      protocol_number: "123", protocol_date: "2026-12-18", subject: "Oggetto", intro: "Intro", request: "Richiesta", reception: "Sede",
      table: { headers: ["Giorno", "Mattina"], rows: [["Martedì", "8-13"], ["Venerdì"]] }, contacts: "Tel", closing: "Saluti", signatory_title: "RUP", signatory: "Nome", internal_note: "Nota",
    },
    declaration_config: { plan_reference: "Piano", default_place: "Marrubiu", privacy_text: "Privacy", notes: "Delega" },
    parcels_total: 10, parcels_without_holder: 0, ...overrides,
  };
}

export function letter(overrides: Partial<PosteDispatchItem> = {}): PosteDispatchItem {
  return {
    id: "i1", batch_item_id: null, notice_number: "R1", shipment_name: "GAIA R1", status: "address_review",
    recipient: { name: "ESEMPIO ANNA", name_extra: "", address: "VIA ESEMPIO 1", cap: "09099", city: "URAS", province: "OR" }, poste_address: null,
    address_review: null, artifact_sha256: "", artifact_size: 1, poste_draft_id: null, poste_status: null, price_amount: null, draft_created_at: null,
    upload_requested_by_user_id: null, upload_requested_by_username: null, upload_job_id: null, sent_at: null, tracking_number: null,
    registered_mail_id: null, error_detail: null, updated_at: "x", ...overrides,
  };
}

export function lot(overrides: Partial<PosteDispatchLotDetail> = {}): PosteDispatchLotDetail {
  return {
    id: "l1", title: "Lettere 1/1", status: "open", created_by: 1, created_by_username: "operatore", credential_id: 1, poste_username: "conto@example.it",
    credential_label: "Conto", created_at: "2026-12-18T10:00:00Z", counts: { address_review: 1 }, priced_total: 1.25, postal_options: {}, portal_snapshot: null,
    draft_expires_at: null, active_job: null, events: [], items: [letter()], ...overrides,
  };
}

export const ACCOUNT = { id: 1, label: "Conto uno", username: "uno@example.it" };

type Answers = Record<string, unknown>;

/** In-memory server: an Error is a failed request, a missing path never answers. */
export function mockSurveyServer(answers: Answers) {
  const readSurvey = vi.fn((_token: string, path: string) => {
    const key = path.split("?")[0];
    if (!(key in answers)) return new Promise(() => undefined);
    return answers[key] instanceof Error ? Promise.reject(answers[key]) : Promise.resolve(answers[key]);
  });
  return {
    readSurvey,
    sendSurvey: vi.fn(),
    uploadSurveyFile: vi.fn().mockResolvedValue({}),
    readSurveyFile: vi.fn().mockResolvedValue(new Blob(["pdf"])),
    downloadSurveyFile: vi.fn().mockResolvedValue(undefined),
    openSurveyPdf: vi.fn((load: () => Promise<Blob>) => load().then(() => undefined)),
  };
}
