"use client";

import { useCallback, useEffect, useState } from "react";

import { WizardGroupList } from "@/components/operazioni/fleet-transactions-wizard-groups";
import {
  createWizardStepActions,
  isAssigned,
  useWizardStepState,
} from "@/components/operazioni/use-fleet-transactions-wizard-state";
import { importFleetTransactions, type UnresolvedRow } from "@/features/operazioni/api/client";
import { firstFile } from "@/lib/file-input";
import { errorMessageOr } from "@/lib/presentation";

type ImportFleetTransactionsModalProps = {
  open: boolean;
  onClose: (didImport: boolean) => void;
};

type ImportResult = {
  imported: number;
  skipped: number;
  errors: string[];
  rows_read: number;
  matched_white_refuels?: number;
  unresolved: UnresolvedRow[];
};

// ─── Step 1: file upload ───────────────────────────────────────────────────

function UploadStep({
  onResult,
}: {
  onResult: (result: ImportResult) => void;
}) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleImport(): Promise<void> {
    if (!selectedFile) { setError("Seleziona un file .xlsx da importare."); return; }
    setIsImporting(true);
    setError(null);
    try {
      const response = await importFleetTransactions(selectedFile);
      onResult(response);
    } catch (err) {
      setError(errorMessageOr(err, "Import non riuscito"));
    } finally {
      setIsImporting(false);
    }
  }

  function handleFile(file: File | null): void {
    setSelectedFile(file);
    setError(null);
  }

  return (
    <div className="space-y-5 px-6 py-6">
      <label
        className={`block rounded-[24px] border-2 border-dashed px-5 py-8 text-center transition ${
          isDragging ? "border-[#1D4E35] bg-[#edf5f0]" : "border-[#d9dfd6] bg-[#fbfcfa]"
        }`}
        onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => { e.preventDefault(); setIsDragging(false); handleFile(firstFile(e.dataTransfer.files)); }}
      >
        <input type="file" accept=".xlsx" className="hidden" onChange={(e) => handleFile(firstFile(e.target.files))} />
        <p className="text-sm font-semibold text-gray-900">
          {selectedFile ? selectedFile.name : "Trascina qui il file .xlsx oppure selezionalo dal computer"}
        </p>
        <p className="mt-2 text-sm text-gray-500">
          Formato supportato: Excel `.xlsx` transazioni flotte con campi `Targa`, `Identificativo`, `Data`, `Ora`, `Km`, `Volume`.
        </p>
        <span className="btn-secondary mt-4 inline-flex">Scegli file</span>
      </label>

      <div className="rounded-[24px] border border-[#d9dfd6] bg-[#fbfcfa] px-4 py-4 text-sm text-gray-600">
        Matching mezzi: `Targa`, `Identificativo`, `Veicolo` contro `plate_number`, `wc_vehicle_id`, `asset_tag`, `code`.
      </div>

      {error && <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="flex justify-end gap-3 border-t border-gray-100 pt-5">
        <button className="btn-primary" type="button" onClick={() => void handleImport()} disabled={isImporting}>
          {isImporting ? "Import in corso..." : "Importa"}
        </button>
      </div>
    </div>
  );
}

// ─── Step 2: result summary (possibly with wizard CTA) ───────────────────

function ResultStep({
  result,
  onWizard,
  onClose,
}: {
  result: ImportResult;
  onWizard: () => void;
  onClose: () => void;
}) {
  return (
    <div className="space-y-5 px-6 py-6">
      <div className="rounded-[24px] border border-[#d9dfd6] bg-[#fbfcfa] p-5">
        <p className="text-sm font-semibold text-gray-900">Esito import</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {[
            { label: "Importate", value: result.imported },
            { label: "Saltate / dup.", value: result.skipped },
            { label: "Righe lette", value: result.rows_read },
          ].map(({ label, value }) => (
            <div key={label} className="rounded-2xl border border-[#e4e8e2] bg-white px-4 py-3">
              <p className="text-xs uppercase tracking-[0.18em] text-gray-500">{label}</p>
              <p className="mt-2 text-2xl font-semibold text-[#183325]">{value}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-gray-600">
          Match con eventi WhiteCompany: <span className="font-semibold text-gray-900">{result.matched_white_refuels ?? 0}</span>
        </p>
        {result.errors.length > 0 && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {result.errors.join(" · ")}
          </div>
        )}
      </div>

      {result.unresolved.length > 0 && (
        <div className="rounded-[24px] border border-amber-200 bg-amber-50 p-5">
          <p className="text-sm font-semibold text-amber-900">
            {result.unresolved.length} transazioni non risolte
          </p>
          <p className="mt-1 text-sm text-amber-800">
            Mezzo o operatore non trovato automaticamente. Puoi assegnare manualmente il veicolo per ciascuna riga.
          </p>
          <button
            className="mt-4 rounded-full bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-800"
            onClick={onWizard}
          >
            Risolvi {result.unresolved.length} casi →
          </button>
        </div>
      )}

      <div className="flex justify-end border-t border-gray-100 pt-5">
        <button className="btn-secondary" type="button" onClick={onClose}>
          Chiudi
        </button>
      </div>
    </div>
  );
}

// ─── Step 3: wizard ───────────────────────────────────────────────────────

function WizardStep({
  unresolved,
  onDone,
  onBack,
}: {
  unresolved: UnresolvedRow[];
  onDone: (imported: number) => void;
  onBack: () => void;
}) {
  const state = useWizardStepState(unresolved);
  const actions = createWizardStepActions(state, unresolved, onDone);

  const resolvedCount = Object.values(state.selections).filter(isAssigned).length;
  const skippedCount = Object.values(state.selections).filter((v) => v === "skip").length;

  return (
    <div className="flex flex-col" style={{ maxHeight: "80vh" }}>
      {/* sticky header */}
      <div className="border-b border-gray-100 px-6 py-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700">Wizard — Transazioni non risolte</p>
            <p className="mt-1 text-sm text-gray-600">
              Assegna un veicolo a ciascun gruppo. Puoi applicarlo a tutte le righe dello stesso operatore in un colpo solo.
            </p>
          </div>
          <div className="shrink-0 text-right text-xs text-gray-500">
            <p><span className="font-semibold text-emerald-700">{resolvedCount}</span> assegnate</p>
            <p><span className="font-semibold text-gray-500">{skippedCount}</span> saltate</p>
            <p className="text-gray-400">{unresolved.length - resolvedCount - skippedCount} da gestire</p>
          </div>
        </div>
      </div>

      {/* scrollable groups */}
      <WizardGroupList
        groups={state.groups}
        vehicleSearch={state.vehicleSearch}
        selections={state.selections}
        vehicles={state.vehicles}
        filteredVehicles={actions.filteredVehicles}
        setVehicleSearch={state.setVehicleSearch}
        setGroupVehicle={actions.setGroupVehicle}
        setSelections={state.setSelections}
      />

      {/* footer */}
      <div className="border-t border-gray-100 px-6 py-4">
        {state.error && <p className="mb-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</p>}
        <div className="flex items-center justify-between gap-3">
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={onBack} disabled={state.submitting}>← Indietro</button>
            <button className="btn-secondary" onClick={() => onDone(0)} disabled={state.submitting}>
              Risolvi più tardi
            </button>
          </div>
          <button
            className="btn-primary"
            onClick={() => void actions.handleSubmit()}
            disabled={state.submitting || resolvedCount === 0}
          >
            {state.submitting ? "Importazione..." : `Importa ${resolvedCount} transazioni`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main modal ───────────────────────────────────────────────────────────

type Step = "upload" | "result" | "wizard" | "done";

export function ImportFleetTransactionsModal({ open, onClose }: ImportFleetTransactionsModalProps) {
  const [step, setStep] = useState<Step>("upload");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [wizardImported, setWizardImported] = useState(0);

  const reset = useCallback(() => {
    setStep("upload");
    setResult(null);
    setWizardImported(0);
  }, []);

  useEffect(() => { if (!open) reset(); }, [open, reset]);

  if (!open) return null;

  const handleResult = (r: ImportResult) => {
    setResult(r);
    setStep("result");
  };

  const handleWizardDone = (imported: number) => {
    setWizardImported(imported);
    setStep("done");
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-[28px] border border-gray-200 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
        {/* header */}
        <div className="border-b border-gray-100 px-6 py-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Transazioni flotte</p>
          <h2 className="mt-2 text-2xl font-semibold text-gray-900">
            {step === "wizard" ? "Risolvi transazioni in sospeso" : "Carica file Excel rifornimenti"}
          </h2>
          {step !== "wizard" && (
            <p className="mt-1 text-sm text-gray-500">
              L&apos;import completa i fuel log con i dati non esposti da WhiteCompany. Le righe già importate vengono saltate.
            </p>
          )}
        </div>

        {step === "upload" && <UploadStep onResult={handleResult} />}

        {step === "result" && result && (
          <>
            <ResultStep
              result={result}
              onWizard={() => setStep("wizard")}
              onClose={() => onClose(true)}
            />
          </>
        )}

        {step === "wizard" && result && (
          <WizardStep
            unresolved={result.unresolved}
            onDone={handleWizardDone}
            onBack={() => setStep("result")}
          />
        )}

        {step === "done" && (
          <div className="px-6 py-8 text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50">
              <span className="text-2xl text-emerald-600">✓</span>
            </div>
            <p className="text-lg font-semibold text-gray-900">
              {wizardImported > 0 ? `${wizardImported} transazioni importate` : "Operazione completata"}
            </p>
            <p className="mt-2 text-sm text-gray-500">
              {wizardImported > 0
                ? "Le transazioni risolte manualmente sono state aggiunte al registro carburante."
                : "Nessuna nuova transazione da importare."}
            </p>
            <button className="btn-primary mt-6" onClick={() => onClose(true)}>Chiudi</button>
          </div>
        )}
      </div>
    </div>
  );
}
