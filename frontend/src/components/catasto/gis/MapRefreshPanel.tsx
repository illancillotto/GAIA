export default function MapRefreshPanel({ refreshing, message, onRefresh }: { refreshing: boolean; message: string | null; onRefresh: () => void }) {
  return (
    <div>
      <p className="text-xs leading-5 text-slate-600">Se la mappa mostra dati vecchi, ricaricala da qui.</p>
      <button type="button" onClick={onRefresh} disabled={refreshing} className="btn-secondary mt-2">
        {refreshing ? "Aggiorno..." : "Aggiorna la mappa"}
      </button>
      {message ? <p role="status" className="mt-2 text-xs font-medium text-emerald-800">{message}</p> : null}
    </div>
  );
}
