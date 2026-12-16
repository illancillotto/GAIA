import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";

import { ElaborazioneRequestWorkspace } from "@/components/elaborazioni/request-workspace";
import { ParcelControlDetail } from "@/components/ruolo/parcel-control-detail";
import { UtenzeSubjectVisuraCard } from "@/components/utenze/utenze-subject-visura-card";
import type { ControlCase } from "@/types/parcel-control";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/auth", () => ({ getStoredAccessToken: () => null }));
vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/elaborazioni/batch-credential-selector", () => ({ BatchCredentialSelector: () => null }));
vi.mock("@/components/ruolo/parcel-control-forms", () => ({ ParcelControlForms: () => null }));
vi.mock("@/components/ruolo/parcel-control-spatial", () => ({ ParcelSpatialPanel: () => null }));

const HINT = "Servizio sospeso: per ora non si possono chiedere nuove visure.";

describe("richieste di visura a servizio sospeso", () => {
  test("Utenze: il pulsante è spento e dice perché", () => {
    const onRequest = vi.fn();
    render(
      <UtenzeSubjectVisuraCard
        requestState={{ identifier: "RSSMRA80A01H501Z", identifierLabel: "Codice fiscale", subjectKind: "PF" }}
        latestVisura={null}
        isRequesting={false}
        error={null}
        result={null}
        isEmbedded={false}
        onRequest={onRequest}
        onPreviewLatest={vi.fn()}
      />,
    );
    const button = screen.getByRole("button", { name: "Richiedi visura" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onRequest).not.toHaveBeenCalled();
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });

  test("Elaborazioni: lotto e visura singola sono spenti, il modello resta scaricabile", () => {
    render(<ElaborazioneRequestWorkspace initialMode="batch" />);
    expect(screen.getByText("Servizio sospeso")).toBeInTheDocument();
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File(["x"], "lotto.csv")] } });
    expect(screen.getByRole("button", { name: "Carica e valida" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Scarica template CSV" })).toBeInTheDocument();
    expect(screen.getByText(HINT)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Visura singola/ }));
    fireEvent.click(screen.getByRole("button", { name: /Ricerca per soggetto/ }));
    expect(screen.getByRole("button", { name: "Avvia ricerca soggetto" })).toBeDisabled();
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });

  test("Pratiche del Ruolo: la richiesta SISTER è spenta", () => {
    const practice = {
      id: "case-1", status: "open", responsible_id: 1, original: { occurrences: [] },
      current: { label: "ORISTANO · 1/100", reference: { comune_nome: "ORISTANO", foglio: "1", particella: "100", subalterno: "", sezione: null } },
      evidence: [], matches: [], parcels: [], visure: [], proposals: [], audit: [],
    } as unknown as ControlCase;
    render(<ParcelControlDetail practice={practice} editable busy={false} save={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Prepara richiesta SISTER" })).toBeDisabled();
    expect(screen.getByText(HINT)).toBeInTheDocument();
  });
});
