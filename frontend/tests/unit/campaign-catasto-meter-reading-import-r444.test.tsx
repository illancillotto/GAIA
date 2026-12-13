import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { MeterReadingImportPanel } from "@/components/catasto/meter-reading-import-panel";

const mockGetStoredAccessToken = vi.fn();
const mockValidate = vi.fn();
const mockImport = vi.fn();

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: () => mockGetStoredAccessToken(),
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoValidateMeterReadingsImport: (...args: unknown[]) => mockValidate(...args),
  catastoImportMeterReadings: (...args: unknown[]) => mockImport(...args),
}));

vi.mock("@/components/catasto/meter-reading-import-report", () => ({
  MeterReadingImportReport: ({ previews }: { previews: Array<{ filename: string; preview: { tag: string } }> }) => (
    <ul data-testid="report">
      {previews.map((item) => (
        <li key={item.filename}>{`${item.filename}|${item.preview.tag}`}</li>
      ))}
    </ul>
  ),
}));

const fileA = new File(["a"], "D01-Sinis 2025.xlsx");
const fileB = new File(["b"], "D02-Arborea 2025.xlsx");

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function selectFiles(files: File[]) {
  fireEvent.change(fileInput(), { target: { files } });
}

function fileInput() {
  return document.getElementById("catasto-meter-readings-file") as HTMLInputElement;
}

const validateButton = () => screen.getByRole("button", { name: /Valida file|Validazione\.\.\./ });
const importButton = () => screen.getByRole("button", { name: /Importa letture|Import in corso\.\.\./ });

describe("MeterReadingImportPanel characterization (R444)", () => {
  beforeEach(() => {
    mockGetStoredAccessToken.mockReset().mockReturnValue("token-1");
    mockValidate.mockReset().mockImplementation((_token: string, file: File) => Promise.resolve({ tag: `v-${file.name}` }));
    mockImport.mockReset().mockImplementation((_token: string, file: File) =>
      Promise.resolve({ righe_importate: file.name.length, righe_con_warning: 1, righe_scartate: 2 }),
    );
  });

  test("renders the initial form with disabled actions and no banners", () => {
    render(<MeterReadingImportPanel />);

    expect(screen.getByText("Import Excel letture")).toBeInTheDocument();
    expect(screen.getByText(/Carica uno o piu file Excel distrettuali/)).toBeInTheDocument();
    expect(screen.getByText("File Excel")).toBeInTheDocument();
    expect(fileInput()).toHaveAttribute("accept", ".xlsx");
    expect(fileInput()).toHaveAttribute("multiple");
    expect(fileInput()).not.toBeDisabled();
    expect(screen.getByLabelText(/Anno override/)).toHaveValue("");
    const select = screen.getByLabelText(/Modalità import/) as HTMLSelectElement;
    expect(select.value).toBe("upsert");
    expect(Array.from(select.options).map((option) => [option.value, option.textContent])).toEqual([
      ["upsert", "Upsert"],
      ["import", "Solo se assente"],
      ["replace", "Replace"],
    ]);
    expect(screen.getByRole("button", { name: "Valida file" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Importa letture" })).toBeDisabled();
    expect(screen.queryByText("Errore")).not.toBeInTheDocument();
    expect(screen.queryByText("Esito import")).not.toBeInTheDocument();
    expect(screen.getByTestId("report")).toBeEmptyDOMElement();
  });

  test("disabled actions without files never reach the API (live gating of the removed guard)", () => {
    render(<MeterReadingImportPanel />);

    fireEvent.click(screen.getByRole("button", { name: "Valida file" }));
    fireEvent.click(screen.getByRole("button", { name: "Importa letture" }));

    expect(mockGetStoredAccessToken).not.toHaveBeenCalled();
    expect(mockValidate).not.toHaveBeenCalled();
    expect(mockImport).not.toHaveBeenCalled();
  });

  test("does nothing without an access token", async () => {
    mockGetStoredAccessToken.mockReturnValue(null);
    render(<MeterReadingImportPanel />);
    selectFiles([fileA]);

    fireEvent.click(screen.getByRole("button", { name: "Valida file" }));
    fireEvent.click(screen.getByRole("button", { name: "Importa letture" }));

    expect(mockGetStoredAccessToken).toHaveBeenCalledTimes(2);
    expect(mockValidate).not.toHaveBeenCalled();
    expect(mockImport).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Valida file" })).not.toBeDisabled();
  });

  test("validates files sequentially with the anno override and shows progress", async () => {
    const first = deferred<{ tag: string }>();
    mockValidate.mockImplementationOnce(() => first.promise);
    render(<MeterReadingImportPanel />);
    selectFiles([fileA, fileB]);
    expect(screen.getByText("2 file selezionati")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Anno override/), { target: { value: "2024" } });

    fireEvent.click(screen.getByRole("button", { name: "Valida file" }));

    expect(await screen.findByText(`Validazione ${fileA.name}...`)).toBeInTheDocument();
    expect(validateButton()).toHaveTextContent("Validazione...");
    expect(validateButton()).toBeDisabled();
    expect(importButton()).toHaveTextContent("Importa letture");
    expect(importButton()).toBeDisabled();
    expect(fileInput()).toBeDisabled();
    expect(mockValidate).toHaveBeenCalledTimes(1);

    await act(async () => {
      first.resolve({ tag: "first" });
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "Valida file" })).not.toBeDisabled());
    expect(mockValidate.mock.calls).toEqual([
      ["token-1", fileA, { anno: 2024 }],
      ["token-1", fileB, { anno: 2024 }],
    ]);
    expect(mockImport).not.toHaveBeenCalled();
    expect(screen.getByText(`${fileA.name}|first`)).toBeInTheDocument();
    expect(screen.getByText(`${fileB.name}|v-${fileB.name}`)).toBeInTheDocument();
    expect(screen.queryByText(/Validazione D0/)).not.toBeInTheDocument();
    expect(screen.queryByText("Esito import")).not.toBeInTheDocument();
    expect(fileInput()).not.toBeDisabled();
  });

  test("validation without anno sends undefined and reports Error messages", async () => {
    mockValidate.mockRejectedValueOnce(new Error("File non valido"));
    render(<MeterReadingImportPanel />);
    selectFiles([fileA]);

    fireEvent.click(screen.getByRole("button", { name: "Valida file" }));

    expect(await screen.findByText("File non valido")).toBeInTheDocument();
    expect(screen.getByText("Errore")).toBeInTheDocument();
    expect(mockValidate).toHaveBeenCalledWith("token-1", fileA, { anno: undefined });
    expect(screen.getByRole("button", { name: "Valida file" })).not.toBeDisabled();
    expect(screen.getByTestId("report")).toBeEmptyDOMElement();
  });

  test("validation falls back to the default message for non-Error rejections", async () => {
    mockValidate.mockRejectedValueOnce("boom");
    render(<MeterReadingImportPanel />);
    selectFiles([fileA]);

    fireEvent.click(screen.getByRole("button", { name: "Valida file" }));

    expect(await screen.findByText("Validazione fallita")).toBeInTheDocument();
  });

  test("imports each file then revalidates it, in order, with the selected mode", async () => {
    const firstImport = deferred<{ righe_importate: number; righe_con_warning: number; righe_scartate: number }>();
    mockImport.mockImplementationOnce(() => firstImport.promise);
    render(<MeterReadingImportPanel />);
    selectFiles([fileA, fileB]);
    fireEvent.change(screen.getByLabelText(/Anno override/), { target: { value: "2023" } });
    fireEvent.change(screen.getByLabelText(/Modalità import/), { target: { value: "replace" } });

    fireEvent.click(screen.getByRole("button", { name: "Importa letture" }));

    expect(await screen.findByText(`Import ${fileA.name}...`)).toBeInTheDocument();
    expect(importButton()).toHaveTextContent("Import in corso...");
    expect(importButton()).toBeDisabled();
    expect(validateButton()).toHaveTextContent("Valida file");
    expect(validateButton()).toBeDisabled();

    await act(async () => {
      firstImport.resolve({ righe_importate: 5, righe_con_warning: 0, righe_scartate: 1 });
    });

    expect(await screen.findByText("Esito import")).toBeInTheDocument();
    const order = [...mockImport.mock.invocationCallOrder, ...mockValidate.mock.invocationCallOrder].sort((a, b) => a - b);
    expect(order).toEqual([
      mockImport.mock.invocationCallOrder[0],
      mockValidate.mock.invocationCallOrder[0],
      mockImport.mock.invocationCallOrder[1],
      mockValidate.mock.invocationCallOrder[1],
    ]);
    expect(mockImport.mock.calls).toEqual([
      ["token-1", fileA, { anno: 2023, mode: "replace" }],
      ["token-1", fileB, { anno: 2023, mode: "replace" }],
    ]);
    expect(mockValidate.mock.calls).toEqual([
      ["token-1", fileA, { anno: 2023 }],
      ["token-1", fileB, { anno: 2023 }],
    ]);
    expect(screen.getByText(`${fileA.name}: 5 righe salvate, 0 con warning, 1 scartate.`)).toBeInTheDocument();
    expect(
      screen.getByText(`${fileB.name}: ${fileB.name.length} righe salvate, 1 con warning, 2 scartate.`),
    ).toBeInTheDocument();
    expect(screen.getByText(`${fileB.name}|v-${fileB.name}`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importa letture" })).not.toBeDisabled();
    expect(screen.queryByText(/Import D0/)).not.toBeInTheDocument();
  });

  test("import clears previous messages and reports Error messages", async () => {
    render(<MeterReadingImportPanel />);
    selectFiles([fileA]);
    fireEvent.click(screen.getByRole("button", { name: "Importa letture" }));
    expect(await screen.findByText("Esito import")).toBeInTheDocument();
    expect(mockImport).toHaveBeenLastCalledWith("token-1", fileA, { anno: undefined, mode: "upsert" });

    mockImport.mockRejectedValueOnce(new Error("Import rifiutato"));
    fireEvent.click(screen.getByRole("button", { name: "Importa letture" }));

    expect(await screen.findByText("Import rifiutato")).toBeInTheDocument();
    expect(screen.queryByText("Esito import")).not.toBeInTheDocument();
    expect(screen.getByText(`${fileA.name}|v-${fileA.name}`)).toBeInTheDocument();
  });

  test("import falls back to the default message for non-Error rejections and validation clears it", async () => {
    mockImport.mockRejectedValueOnce({ detail: "x" });
    render(<MeterReadingImportPanel />);
    selectFiles([fileA]);

    fireEvent.click(screen.getByRole("button", { name: "Importa letture" }));
    expect(await screen.findByText("Import fallito")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Valida file" }));
    await waitFor(() => expect(screen.queryByText("Import fallito")).not.toBeInTheDocument());
    expect(screen.queryByText("Errore")).not.toBeInTheDocument();
  });
});
