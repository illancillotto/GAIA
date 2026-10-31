"use client";

import { useEffect, useState } from "react";

import { ImportFuelCardsBody, type ImportResult } from "@/components/operazioni/import-fuel-cards-body";
import { importFuelCards } from "@/features/operazioni/api/client";
import { errorMessageOr } from "@/lib/presentation";

type ImportFuelCardsModalProps = {
  open: boolean;
  onClose: (didImport: boolean) => void;
};

export function ImportFuelCardsModal({ open, onClose }: ImportFuelCardsModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedFile(null);
      setIsDragging(false);
      setIsImporting(false);
      setError(null);
      setResult(null);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  async function handleImport(): Promise<void> {
    if (!selectedFile) {
      setError("Seleziona un file .xlsx da importare.");
      return;
    }

    setIsImporting(true);
    setError(null);
    try {
      const response = await importFuelCards(selectedFile);
      setResult(response);
    } catch (currentError) {
      setError(errorMessageOr(currentError, "Import non riuscito"));
    } finally {
      setIsImporting(false);
    }
  }

  function handleFile(file: File | null): void {
    setSelectedFile(file);
    setResult(null);
    setError(null);
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-[28px] border border-gray-200 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
        <div className="border-b border-gray-100 px-6 py-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Carte carburante</p>
          <h2 className="mt-2 text-2xl font-semibold text-gray-900">Carica file Excel carte</h2>
          <p className="mt-1 text-sm text-gray-500">
            L&apos;import aggiorna anagrafica carte (PAN) e traccia i passaggi tra operatori quando cambia il campo Driver.
          </p>
        </div>

        <ImportFuelCardsBody
          selectedFile={selectedFile}
          isDragging={isDragging}
          onDraggingChange={setIsDragging}
          onFile={handleFile}
          error={error}
          result={result}
        />

        <div className="flex items-center justify-end gap-3 border-t border-gray-100 px-6 py-5">
          <button className="btn-secondary" type="button" onClick={() => onClose(Boolean(result))} disabled={isImporting}>
            Chiudi
          </button>
          <button className="btn-primary" type="button" onClick={() => void handleImport()} disabled={isImporting}>
            {isImporting ? "Import in corso..." : "Importa"}
          </button>
        </div>
      </div>
    </div>
  );
}

