import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { UtenzeSubjectsSection } from "@/components/utenze/utenze-subjects-section";
import type { UtenzeAuditLog, UtenzeSubjectListItem } from "@/types/api";

const api = vi.hoisted(() => ({
  getUtenzeSubjects: vi.fn(),
  getUtenzeSubjectAuditLog: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getUtenzeSubjects: api.getUtenzeSubjects,
  getUtenzeSubjectAuditLog: api.getUtenzeSubjectAuditLog,
}));

const subject: UtenzeSubjectListItem = {
  id: "subject-1",
  subject_type: "person",
  status: "active",
  source_system: "nas",
  source_external_id: null,
  source_name_raw: "Rossi_Mario_RSSMRA80A01H501U",
  display_name: "Rossi Mario",
  codice_fiscale: "RSSMRA80A01H501U",
  partita_iva: null,
  nas_folder_path: "/archive/R/Rossi_Mario",
  nas_folder_letter: "R",
  requires_review: false,
  imported_at: null,
  document_count: 0,
  created_at: "2026-10-01T08:00:00Z",
  updated_at: "2026-10-02T08:00:00Z",
};

function xlsxUpdate(id: string, before: Record<string, unknown>, after: Record<string, unknown>): UtenzeAuditLog {
  return {
    id,
    subject_id: "subject-1",
    changed_by_user_id: null,
    action: "xlsx_import_updated",
    diff_json: { before, after },
    changed_at: "2026-10-03T08:00:00Z",
  };
}

async function openHistory(entries: UtenzeAuditLog[]): Promise<HTMLElement[]> {
  api.getUtenzeSubjects.mockResolvedValue({ items: [subject], total: 1, page: 1, page_size: 20 });
  api.getUtenzeSubjectAuditLog.mockResolvedValue(entries);
  render(<UtenzeSubjectsSection token="token" />);
  await waitFor(() => expect(screen.queryByText("Caricamento utenti in corso.")).not.toBeInTheDocument());
  fireEvent.click(screen.getByTitle("Visualizza storico modifiche"));
  await waitFor(() => expect(screen.queryByText("Caricamento storico...")).not.toBeInTheDocument());
  const modal = screen.getByRole("dialog");
  return within(modal).getAllByText("Aggiornato da import Excel").map((label) => label.closest("div.rounded-xl") as HTMLElement);
}

function diffColumn(card: HTMLElement, heading: "Prima" | "Dopo"): HTMLElement {
  return within(card).getByText(heading).nextElementSibling as HTMLElement;
}

function columnRows(column: HTMLElement): { text: string | null; className: string; keyClassName: string }[] {
  return Array.from(column.children, (row) => ({
    text: row.textContent,
    className: row.className,
    keyClassName: (row.firstElementChild as HTMLElement).className,
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("UtenzeSubjectsSection xlsx history diff", () => {
  test("lists only the changed keys among the first eight of after, in after order, in both columns", async () => {
    const after = {
      cognome: "Rossi",
      nome: "Maria",
      eta: 40,
      email: null,
      vuoto: "",
      telefono: "0783",
      comune: undefined,
      cap: "09170",
      nono: "oltre il limite",
    };
    const before = { nome: "Mario", eta: "40", email: "old@example.test", vuoto: null, cognome: "Rossi", comune: "Oristano", nono: "x" };

    const [card] = await openHistory([xlsxUpdate("a1", before, after)]);

    expect(columnRows(diffColumn(card, "Prima"))).toEqual([
      { text: "nome: Mario", className: "line-through text-gray-400", keyClassName: "font-medium" },
      { text: "email: old@example.test", className: "line-through text-gray-400", keyClassName: "font-medium" },
      { text: "telefono: —", className: "line-through text-gray-400", keyClassName: "font-medium" },
      { text: "comune: Oristano", className: "line-through text-gray-400", keyClassName: "font-medium" },
      { text: "cap: —", className: "line-through text-gray-400", keyClassName: "font-medium" },
    ]);
    expect(columnRows(diffColumn(card, "Dopo"))).toEqual([
      { text: "nome: Maria", className: "font-medium text-sky-700", keyClassName: "" },
      { text: "email: —", className: "font-medium text-sky-700", keyClassName: "" },
      { text: "telefono: 0783", className: "font-medium text-sky-700", keyClassName: "" },
      { text: "comune: —", className: "font-medium text-sky-700", keyClassName: "" },
      { text: "cap: 09170", className: "font-medium text-sky-700", keyClassName: "" },
    ]);
    expect(within(card).getByText("Prima")).toHaveClass("mb-1", "font-semibold", "text-gray-500");
    expect(diffColumn(card, "Prima")).toHaveClass("space-y-0.5", "text-gray-600");
    expect(diffColumn(card, "Dopo").parentElement?.parentElement).toHaveClass("mt-3", "grid", "gap-2", "text-xs", "sm:grid-cols-2");
  });

  test("keeps both column headings with empty lists when nothing changed or after is empty", async () => {
    const [unchanged, emptyAfter] = await openHistory([
      xlsxUpdate("a1", { nome: "Mario", eta: 40, note: null }, { nome: "Mario", eta: "40", note: "" }),
      xlsxUpdate("a2", { nome: "Mario" }, {}),
    ]);

    for (const card of [unchanged, emptyAfter]) {
      expect(diffColumn(card, "Prima").children).toHaveLength(0);
      expect(diffColumn(card, "Dopo").children).toHaveLength(0);
      expect(card.querySelectorAll("div.mt-2")).toHaveLength(0);
    }
  });
});
