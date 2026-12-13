"use client";

import { CatastoFilePicker } from "./file-picker";

export type MeterReadingImportMode = "upsert" | "import" | "replace";

type MeterReadingImportFormProps = {
  files: File[];
  anno: string;
  mode: MeterReadingImportMode;
  busy: "validate" | "import" | null;
  progressMessage: string | null;
  onFilesChange: (files: File[]) => void;
  onAnnoChange: (anno: string) => void;
  onModeChange: (mode: MeterReadingImportMode) => void;
  onValidate: () => void;
  onImport: () => void;
};

export function MeterReadingImportForm({
  files,
  anno,
  mode,
  busy,
  progressMessage,
  onFilesChange,
  onAnnoChange,
  onModeChange,
  onValidate,
  onImport,
}: MeterReadingImportFormProps) {
  const actionsDisabled = files.length === 0 || busy !== null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4">
        <p className="section-title">Import Excel letture</p>
        <p className="section-copy">Carica uno o piu file Excel distrettuali: il sistema deduce automaticamente il distretto dal nome file e importa ogni file in sequenza.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <CatastoFilePicker
          id="catasto-meter-readings-file"
          label="File Excel"
          accept=".xlsx"
          files={files}
          multiple
          disabled={busy !== null}
          onChange={() => undefined}
          onChangeFiles={onFilesChange}
          hint="Usa file `.xlsx` nel formato tipo `D01-Sinis 2025.xlsx`. Se un file export non viene letto, riaprilo e salvalo di nuovo come `.xlsx`."
        />
        <label className="block text-sm font-medium text-slate-700">
          Anno override
          <input className="form-control mt-1" value={anno} onChange={(event) => onAnnoChange(event.target.value)} />
          <span className="mt-1 block text-xs font-normal text-slate-400">Lascia il valore corretto per forzarlo su tutti i file, oppure svuota il campo per dedurlo dal nome file.</span>
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Modalità import
          <select className="form-control mt-1" value={mode} onChange={(event) => onModeChange(event.target.value as MeterReadingImportMode)}>
            <option value="upsert">Upsert</option>
            <option value="import">Solo se assente</option>
            <option value="replace">Replace</option>
          </select>
        </label>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <button className="btn-secondary" onClick={onValidate} disabled={actionsDisabled} type="button">
          {busy === "validate" ? "Validazione..." : "Valida file"}
        </button>
        <button className="btn-primary" onClick={onImport} disabled={actionsDisabled} type="button">
          {busy === "import" ? "Import in corso..." : "Importa letture"}
        </button>
        {progressMessage ? <span className="text-sm text-slate-500">{progressMessage}</span> : null}
      </div>
    </div>
  );
}
