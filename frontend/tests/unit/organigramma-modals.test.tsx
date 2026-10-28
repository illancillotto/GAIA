import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { CreateUnitModal, AddOverrideModal } from "@/features/organigramma/organigramma-workspace";
import { ReplaceImportConfirmModal } from "@/features/organigramma/organigramma-replace-import-modal";
import type { ApplicationUser, OrgUnitTreeNode } from "@/types/api";

const parent: OrgUnitTreeNode = {
  id: "parent", nome: "Direzione", tipo: "direzione", parent_id: null,
  canvas_x: 0, canvas_y: 0, source: "manuale", wc_area_id: null, legacy_team_id: null,
  is_active: true, sort_order: 0, person_count: 0, child_count: 0, children: [],
};
const user = { id: 1, full_name: null, username: "operatore" } as ApplicationUser;

describe("unit creation modal", () => {
  test.each([new Error("Creazione rifiutata"), "errore remoto"])("allows retry after its callback rejects (%s)", async (failure) => {
    const create = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined);
    render(<CreateUnitModal units={[parent]} unassignedUsers={[user]} defaultParentId="parent" defaultType="settore" onClose={vi.fn()} onCreate={create} />);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: " Nuovo settore " } });
    fireEvent.change(screen.getByLabelText("Responsabile iniziale"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea unità" }));
    expect(await screen.findByText(failure instanceof Error ? failure.message : "Errore di creazione")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crea unità" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Crea unità" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(create).toHaveBeenLastCalledWith({ nome: "Nuovo settore", tipo: "settore", parent_id: "parent", source: "manuale", is_active: true }, 1);
  });

  test("validates input and updates defaults when props change", () => {
    const create = vi.fn();
    const close = vi.fn();
    const props = { units: [parent], unassignedUsers: [user], defaultParentId: null, defaultType: "settore" as const, onClose: close, onCreate: create };
    const rendered = render(<CreateUnitModal {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Crea unità" }));
    expect(screen.getByText("Inserisci il nome della nuova unità.")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    rendered.rerender(<CreateUnitModal {...props} defaultParentId="parent" defaultType="reparto" />);
    expect(screen.getByLabelText("Tipo")).toHaveValue("reparto");
    expect(screen.getByLabelText("Unità padre")).toHaveValue("parent");
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "squadra" } });
    fireEvent.change(screen.getByLabelText("Unità padre"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Responsabile iniziale"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Responsabile iniziale"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(close).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("dialog").firstElementChild!);
    expect(close).toHaveBeenCalledTimes(2);
  });

  test("creates a root without a responsible person", async () => {
    const create = vi.fn().mockResolvedValue(undefined);
    render(<CreateUnitModal units={[]} unassignedUsers={[]} defaultParentId={null} defaultType="direzione" onClose={vi.fn()} onCreate={create} />);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Radice" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea unità" }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ nome: "Radice", tipo: "direzione", parent_id: null, source: "manuale", is_active: true }, null));
  });

  test("preserves validation when the default parent is absent from the catalog", async () => {
    const create = vi.fn().mockResolvedValue(undefined);
    render(<CreateUnitModal units={[parent]} unassignedUsers={[]} defaultParentId="missing" defaultType="settore" onClose={vi.fn()} onCreate={create} />);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Settore" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea unità" }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ nome: "Settore", tipo: "settore", parent_id: "missing", source: "manuale", is_active: true }, null));
  });

  test("rejects a sector under a reparto and sends the selected responsible as a number", async () => {
    const reparto: OrgUnitTreeNode = { ...parent, id: "reparto", nome: "Reparto", tipo: "reparto", parent_id: "parent" };
    const other = { id: 7, full_name: "Mario Rossi", username: "mrossi" } as ApplicationUser;
    const create = vi.fn().mockResolvedValue(undefined);
    render(<CreateUnitModal units={[parent, reparto]} unassignedUsers={[user, other]} defaultParentId="reparto" defaultType="settore" onClose={vi.fn()} onCreate={create} />);
    expect(screen.getByText(/I nuovi settori sono pensati/)).toBeInTheDocument();
    expect(screen.getAllByRole("option", { name: "Mario Rossi" })).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Settore" } });
    fireEvent.click(screen.getByRole("button", { name: "Crea unità" }));
    expect(screen.getByText("Un settore non può essere creato sotto un reparto o una squadra.")).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Unità padre"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Responsabile iniziale"), { target: { value: "7" } });
    expect(screen.getByLabelText("Responsabile iniziale")).toHaveValue("7");
    fireEvent.click(screen.getByRole("button", { name: "Crea unità" }));
    expect(screen.getByRole("button", { name: "Creazione…" })).toBeDisabled();
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0]![1]).toBe(7);
    expect(Object.keys(create.mock.calls[0]![0])).toEqual(["nome", "tipo", "parent_id", "source", "is_active"]);
    expect(create.mock.calls[0]![0]).toMatchObject({ tipo: "settore", parent_id: null });
    expect(screen.queryByText("Un settore non può essere creato sotto un reparto o una squadra.")).not.toBeInTheDocument();
  });

});

describe("replacement confirmation modal", () => {
  test("handles absent summary and filename, closes and applies the confirmation phrase", () => {
    const close = vi.fn();
    const confirm = vi.fn();
    const change = vi.fn();
    const props = { entityLabel: "struttura", filename: null, summary: null, confirmText: "", busy: false, onChangeConfirmText: change, onClose: close, onConfirm: confirm };
    const rendered = render(<ReplaceImportConfirmModal {...props} />);
    expect(screen.queryByText(/File selezionato/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conferma replace" })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("SOSTITUISCI"), { target: { value: "SOSTITUISCI" } });
    expect(change).toHaveBeenCalledWith("SOSTITUISCI");
    rendered.rerender(<ReplaceImportConfirmModal {...props} confirmText="SOSTITUISCI" />);
    fireEvent.click(screen.getByRole("button", { name: "Conferma replace" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    rendered.rerender(<ReplaceImportConfirmModal {...props} confirmText="SOSTITUISCI" busy />);
    expect(screen.getByRole("button", { name: "Import..." })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    fireEvent.click(screen.getByRole("dialog").firstElementChild!);
    expect(close).toHaveBeenCalledTimes(2);
  });

  test.each([
    {
      name: "blocking errors and warnings",
      summary: { units: 4, assignments: 7, overrides: 2, schemaVersion: 3, errors: ["Unità duplicata", "Parent mancante"], warnings: ["Utente sconosciuto"] },
      stats: [["Schema", "3"], ["Unità", "4"], ["Assegnazioni", "7"], ["Override", "2"]],
      errorsBox: true,
      warningsBox: true,
    },
    {
      name: "a clean file without schema version",
      summary: { units: 0, assignments: 1, overrides: 0, schemaVersion: null, errors: [], warnings: [] },
      stats: [["Schema", "n/d"], ["Unità", "0"], ["Assegnazioni", "1"], ["Override", "0"]],
      errorsBox: false,
      warningsBox: false,
    },
  ])("renders the snapshot analysis for $name", ({ summary, stats, errorsBox, warningsBox }) => {
    render(<ReplaceImportConfirmModal entityLabel="struttura" filename="snapshot.json" summary={summary} confirmText="SOSTITUISCI" busy={false} onChangeConfirmText={vi.fn()} onClose={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.getByText("snapshot.json")).toBeInTheDocument();
    for (const [label, value] of stats) {
      expect(screen.getByText(label).nextElementSibling).toHaveTextContent(value);
    }
    const errorsTitle = screen.queryByText("Problemi bloccanti nel file JSON");
    const warningsTitle = screen.queryByText("Avvisi da verificare");
    expect(Boolean(errorsTitle)).toBe(errorsBox);
    expect(Boolean(warningsTitle)).toBe(warningsBox);
    if (errorsTitle) {
      expect(Array.from(errorsTitle.parentElement!.querySelectorAll("li"), (item) => item.textContent)).toEqual(summary.errors);
      expect(errorsTitle.parentElement).toHaveTextContent("Correggi il file prima di usare la modalità replace.");
    }
    if (warningsTitle) {
      expect(Array.from(warningsTitle.parentElement!.querySelectorAll("li"), (item) => item.textContent)).toEqual(summary.warnings);
      expect(warningsTitle.parentElement).not.toHaveTextContent("Correggi il file");
    }
    expect(screen.getByRole("button", { name: "Conferma replace" })).toHaveProperty("disabled", errorsBox);
  });
});

describe("override creation modal", () => {
  test("uses usernames when full names are absent for viewer and user target", () => {
    render(<AddOverrideModal users={[user]} units={[parent]} onClose={vi.fn()} onCreate={vi.fn()} />);
    expect(screen.getByLabelText("Viewer (utente)")).toHaveTextContent("operatore");
    fireEvent.change(screen.getByLabelText("Tipo target"), { target: { value: "user" } });
    expect(screen.getByLabelText("Target")).toHaveTextContent("operatore");
  });
  test("allows empty catalogs and cancels without creating an override", () => {
    const create = vi.fn();
    const close = vi.fn();
    render(<AddOverrideModal users={[]} units={[]} onClose={close} onCreate={create} />);
    fireEvent.click(screen.getByRole("button", { name: "Crea eccezione" }));
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    fireEvent.click(screen.getByRole("dialog").firstElementChild!);
    expect(close).toHaveBeenCalledTimes(2);
  });
  test.each([
    ["org_unit", {}, { target_org_unit_id: "parent", target_user_id: null, valid_from: null, valid_to: null }],
    ["user", { "Valido da": "2026-10-02", "Valido fino a": "2026-10-09" }, {
      target_org_unit_id: null, target_user_id: 1, valid_from: "2026-10-02T00:00:00.000Z", valid_to: "2026-10-09T00:00:00.000Z",
    }],
  ] as const)("sends the %s target payload with stable key order", async (targetType, dates, expected) => {
    const create = vi.fn().mockResolvedValue(undefined);
    render(<AddOverrideModal users={[user]} units={[parent]} onClose={vi.fn()} onCreate={create} />);
    fireEvent.change(screen.getByLabelText("Tipo target"), { target: { value: targetType } });
    for (const [label, value] of Object.entries(dates)) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Crea eccezione" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const payload = create.mock.calls[0][0];
    expect(Object.keys(payload)).toEqual([
      "viewer_user_id", "target_type", "target_org_unit_id", "target_user_id", "scope", "motivo", "valid_from", "valid_to",
    ]);
    expect(payload).toEqual({ viewer_user_id: 1, target_type: targetType, scope: "read", motivo: null, ...expected });
    expect(screen.getByRole("button", { name: "Salvataggio…" })).toBeDisabled();
  });
  test("lists the three scopes in order and the same users for viewer and user target", () => {
    const second = { id: 2, full_name: "Anna Cabras", username: "acabras" } as ApplicationUser;
    render(<AddOverrideModal users={[user, second]} units={[parent]} onClose={vi.fn()} onCreate={vi.fn()} />);
    const optionTexts = (label: string) => Array.from(screen.getByLabelText(label).querySelectorAll("option"), (o) => [o.value, o.textContent]);
    expect(optionTexts("Scope")).toEqual([["read", "Lettura"], ["approve", "Approvazione"], ["full", "Completo"]]);
    expect(optionTexts("Viewer (utente)")).toEqual([["1", "operatore"], ["2", "Anna Cabras"]]);
    fireEvent.change(screen.getByLabelText("Tipo target"), { target: { value: "user" } });
    expect(optionTexts("Target")).toEqual(optionTexts("Viewer (utente)"));
  });
});
