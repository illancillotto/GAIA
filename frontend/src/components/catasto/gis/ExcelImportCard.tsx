export default function ExcelImportCard({ file, busy, onFile }: { file: File | null; busy: boolean; onFile: (file: File | null) => void }) {
  return (
    <div>
      <label className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-3 text-center ${busy ? "cursor-wait border-slate-200 bg-slate-50 opacity-60" : "cursor-pointer border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50"}`}>
        <input type="file" accept=".xlsx,.xls" className="sr-only" disabled={busy} onChange={(event) => onFile(event.target.files?.[0] ?? null)} />
        <ExcelImportLabel fileName={file?.name} busy={busy} />
      </label>
      <p className="mt-2 text-xs leading-5 text-slate-600">
        Il file deve avere le colonne <strong>comune</strong>, <strong>sezione</strong>, <strong>foglio</strong>, <strong>particella</strong> e <strong>sub</strong>. Al massimo 5.000 righe.
      </p>
    </div>
  );
}

function ExcelImportLabel({ fileName, busy }: { fileName?: string; busy: boolean }) {
  if (busy) return <span className="text-sm font-semibold text-emerald-900">Caricamento…</span>;
  return (
    <>
      <span className="max-w-full truncate text-sm font-semibold text-emerald-900">{fileName ?? "Scegli il file Excel"}</span>
      {fileName ? <span className="text-xs text-slate-600">Clicca per cambiare file</span> : null}
    </>
  );
}
