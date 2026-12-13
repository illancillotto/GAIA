import { fmtDate } from "./vehicle-format";

export function AutodocLinkControls({
  url,
  autodocUrl,
  saving,
  syncing,
  onUrlChange,
  onSave,
  onSync,
}: {
  url: string;
  autodocUrl: string | null;
  saving: boolean;
  syncing: boolean;
  onUrlChange: (url: string) => void;
  onSave: () => Promise<void>;
  onSync: () => Promise<void>;
}) {
  return (
    <>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto_auto]">
        <input
          value={url}
          onChange={(event) => onUrlChange(event.target.value)}
          placeholder="https://www.auto-doc.it/ricambi-auto/..."
          className="min-w-0 rounded-2xl border border-[#d8dfd8] bg-white px-4 py-3 text-sm text-gray-900 outline-none transition focus:border-[#1D4E35]"
        />
        <button type="button" className="btn-primary" disabled={saving} onClick={() => void onSave()}>
          {saving ? "Salvataggio..." : "Salva link"}
        </button>
        {autodocUrl ? (
          <a href={autodocUrl} target="_blank" rel="noreferrer" className="btn-secondary text-center">
            Apri AUTODOC
          </a>
        ) : (
          <button type="button" className="btn-secondary" disabled>
            Apri AUTODOC
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-primary" disabled={syncing || !autodocUrl} onClick={() => void onSync()}>
          {syncing ? "Accodamento..." : "Sincronizza dettagli automezzo"}
        </button>
      </div>
    </>
  );
}

export function AutodocSyncNote({ syncedAt, syncError }: { syncedAt: string | null; syncError: string | null }) {
  return (
    <div className="rounded-2xl border border-[#e6ebe5] bg-[#f8faf8] p-4 text-sm text-gray-600">
      <p className="font-medium text-gray-900">Nota tecnica</p>
      <p className="mt-1">
        La sincronizzazione passa da un worker browser Playwright dedicato, perché le richieste server-to-server dirette verso AUTODOC vengono bloccate da Cloudflare con pagina
        {" "}
        <span className="font-medium">Just a moment…</span>.
        In questa prima versione il worker sincronizza i mezzi che hanno gia un link AUTODOC salvato.
      </p>
      {syncedAt ? (
        <p className="mt-2 text-xs text-gray-500">Ultimo tentativo sync: {fmtDate(syncedAt)}</p>
      ) : null}
      {syncError ? <p className="mt-2 text-xs text-amber-700">{syncError}</p> : null}
    </div>
  );
}

export function AutodocSavedData({ title, entries }: { title: string | null; entries: [string, string][] }) {
  return (
    <div className="rounded-2xl border border-[#e6ebe5] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500">Dati AUTODOC salvati</p>
      {title ? <p className="mt-2 text-sm font-semibold text-gray-900">{title}</p> : null}
      {entries.length > 0 ? (
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {entries.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-[#edf1ec] bg-[#fbfcfa] px-3 py-2">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gray-500">{label}</dt>
              <dd className="mt-1 text-sm text-gray-900">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
