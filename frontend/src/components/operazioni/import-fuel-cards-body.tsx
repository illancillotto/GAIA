import { firstFile } from "@/lib/file-input";

export type ImportResult = {
  imported: number;
  updated: number;
  skipped: number;
  assignments_created: number;
  assignments_closed: number;
  rows_read: number;
  unmatched_drivers: number;
  errors: string[];
};

type ImportFuelCardsBodyProps = {
  selectedFile: File | null;
  isDragging: boolean;
  onDraggingChange: (isDragging: boolean) => void;
  onFile: (file: File | null) => void;
  error: string | null;
  result: ImportResult | null;
};

export function ImportFuelCardsBody({
  selectedFile,
  isDragging,
  onDraggingChange,
  onFile,
  error,
  result,
}: ImportFuelCardsBodyProps) {
  return (
    <div className="space-y-5 px-6 py-6">
      <label
        className={`block rounded-[24px] border-2 border-dashed px-5 py-8 text-center transition ${
          isDragging ? "border-[#1D4E35] bg-[#edf5f0]" : "border-[#d9dfd6] bg-[#fbfcfa]"
        }`}
        onDragOver={(event) => {
          event.preventDefault();
          onDraggingChange(true);
        }}
        onDragLeave={() => onDraggingChange(false)}
        onDrop={(event) => {
          event.preventDefault();
          onDraggingChange(false);
          onFile(firstFile(event.dataTransfer.files));
        }}
      >
        <input
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={(event) => onFile(firstFile(event.target.files))}
        />
        <p className="text-sm font-semibold text-gray-900">
          {selectedFile ? selectedFile.name : "Trascina qui il file .xlsx oppure selezionalo dal computer"}
        </p>
        <p className="mt-2 text-sm text-gray-500">
          Formato atteso: `Codice`, `Driver`, `Sigla`, `Bloccata`, `PAN`, `N. Carta/Emissione`, `Data Scadenza`, `Prodotti`, `COD`.
        </p>
        <span className="btn-secondary mt-4 inline-flex">Scegli file</span>
      </label>

      <div className="rounded-[24px] border border-[#d9dfd6] bg-[#fbfcfa] px-4 py-4 text-sm text-gray-600">
        Matching operatori: colonna `Driver` → `WCOperator.last_name + first_name` (varianti con virgola o parentesi vengono normalizzate).
        I cambi carta vengono tracciati come storico con data = momento import.
      </div>

      {error ? <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p> : null}

      {result ? (
        <div className="rounded-[24px] border border-[#d9dfd6] bg-[#fbfcfa] p-5">
          <p className="text-sm font-semibold text-gray-900">Esito import</p>
          <div className="mt-3 grid gap-3 md:grid-cols-4">
            {[
              { label: "Nuove", value: result.imported },
              { label: "Aggiornate", value: result.updated },
              { label: "Passaggi", value: result.assignments_created },
              { label: "Driver non matchati", value: result.unmatched_drivers },
            ].map(({ label, value }) => (
              <div key={label} className="rounded-2xl border border-[#e4e8e2] bg-white px-4 py-3">
                <p className="text-xs uppercase tracking-[0.18em] text-gray-500">{label}</p>
                <p className="mt-2 text-2xl font-semibold text-[#183325]">{value}</p>
              </div>
            ))}
          </div>
          {result.errors.length > 0 ? (
            <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Errori: {result.errors.join(" · ")}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
